import { basename } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";

const tailnet = /^https:\/\/[\w.-]+\.ts\.net(?::\d+)?\//i;

export default function dripNotifications(pi: ExtensionAPI): void {
  if (process.platform !== "darwin" || process.env.DRIP_HOOK === "off") return;

  let run: { started: number; handedOff: boolean } | undefined;
  let waiting: { key: string; id: string } | undefined;
  // A fast answer must not dismiss a card before its asynchronous show finishes.
  let pending = Promise.resolve();
  function enqueue(action: () => Promise<void>) {
    pending = pending.then(action).catch(() => {});
  }
  const exec = (args: string[]) => pi.exec("drip", args, { timeout: 2500 });
  const main = (ctx: ExtensionContext) =>
    ctx.mode === "tui" && ctx.hasUI && ctx.agent.kind === "main";
  const id = (ctx: ExtensionContext) =>
    `omp:${ctx.sessionManager.getSessionId()}`;
  function notification(ctx: ExtensionContext, args: string[]) {
    const session = ctx.sessionManager
      .getSessionName()
      ?.replace(/ +/g, " ")
      .trim();
    const project = basename(ctx.cwd) || ctx.cwd;
    const pane = process.env.TMUX_PANE;
    return async () => {
      let windowName = "";
      if (pane) {
        const result = await pi
          .exec(
            "tmux",
            ["display-message", "-p", "-t", pane, "#{window_name}"],
            { timeout: 500 },
          )
          .catch(() => undefined);
        if (result?.code === 0) windowName = result.stdout.trim();
      }
      const [kind, ...options] = args;
      const clean = (text: string) =>
        text
          .replace(
            /[\uE000-\uF8FF\u{F0000}-\u{FFFFD}\u{100000}-\u{10FFFD}]/gu,
            "",
          )
          .replace(/ +/g, " ")
          .trim();
      const title = windowName
        ? `[${clean(windowName)}] ${clean(session || "") || project}`
        : `OMP · ${clean(session || "") || project}`;
      await exec([kind, title, ...options]);
    };
  }

  function dismiss() {
    if (!waiting) return;
    const card = waiting.id;
    waiting = undefined;
    enqueue(async () => {
      await exec(["dismiss", "--id", card]);
    });
  }

  function attention(ctx: ExtensionContext, key: string, detail: string) {
    if (!main(ctx)) return;
    const card = id(ctx);
    waiting = { key, id: card };
    const args = [
      "warn",
      "-d",
      detail,
      "--id",
      card,
      "--stay",
      "--sound",
      "none",
    ];
    const show = notification(ctx, args);
    enqueue(async () => {
      if (waiting?.key === key) await show();
    });
  }

  function reset() {
    dismiss();
    run = undefined;
  }
  pi.on("session_switch", reset);
  pi.on("session_branch", reset);
  pi.on("session_clear", reset);
  pi.on("session_shutdown", () => {
    reset();
    return pending;
  });
  pi.on("agent_start", (_, ctx) => {
    if (main(ctx)) run ??= { started: Date.now(), handedOff: false };
  });
  pi.on("tool_execution_start", (event, ctx) => {
    if (event.toolName === "ask")
      attention(ctx, event.toolCallId, "Нужен твой ответ");
  });
  pi.on("tool_execution_end", (event) => {
    if (waiting?.key === event.toolCallId) dismiss();
  });
  pi.on("plan_review_requested", (event, ctx) => {
    attention(ctx, event.reviewId, "План ждёт проверки");
  });
  pi.on("plan_review_resolved", (event) => {
    if (waiting?.key === event.reviewId) dismiss();
  });

  pi.on("tool_result", (event, ctx) => {
    if (!main(ctx) || event.isError) return;
    let review: string | undefined;
    let thread: string | undefined;
    if (event.toolName === "plannotator") {
      const { details } = event;
      if (
        !details ||
        typeof details !== "object" ||
        !("url" in details) ||
        typeof details.url !== "string" ||
        !("action" in details) ||
        (details.action !== "review" &&
          details.action !== "annotate" &&
          details.action !== "last")
      )
        return;
      review = details.url;
    } else if (
      event.toolName === "plannotator_inbox" &&
      event.input.action === "send_message"
    ) {
      const first = event.content[0];
      if (first?.type !== "text") return;
      thread =
        /^Sent to the Plannotator Inbox asking \d+ questions?[^\n]*?, thread (msg_[A-Za-z0-9]+):/.exec(
          first.text,
        )?.[1];
      if (!thread) return;
    } else return;

    if (run) run.handedOff = true;
    const args = [
      "warn",
      "-d",
      thread ? "Вопрос в Inbox" : "Открыто ревью Plannotator",
      "--id",
      id(ctx),
      "--sound",
      "none",
      "--seconds",
      "30",
    ];
    const show = notification(ctx, args);
    enqueue(async () => {
      let url = review;
      if (thread) {
        try {
          const status = await pi.exec(
            "plannotator",
            ["inbox", "status", "--json"],
            { timeout: 2000 },
          );
          const { running, tailnet_url } = JSON.parse(status.stdout);
          if (
            status.code === 0 &&
            running === true &&
            typeof tailnet_url === "string" &&
            tailnet.test(tailnet_url)
          ) {
            const response = await fetch(
              new URL("/api/inbox/health", tailnet_url),
              {
                redirect: "error",
                signal: AbortSignal.timeout(2000),
              },
            );
            const health: unknown = await response.json();
            if (
              response.ok &&
              health &&
              typeof health === "object" &&
              "ok" in health &&
              health.ok === true &&
              "app" in health &&
              health.app === "plannotator-inbox"
            ) {
              url = new URL(`#thread=${thread}`, tailnet_url).href;
            }
          }
        } catch {
          /* Without a published route the card still returns to tmux. */
        }
      }
      if (url && tailnet.test(url)) {
        args.push("--open", url, "--button", "Открыть");
      }
      await show();
    });
  });

  pi.on("agent_end", (event, ctx) => {
    if (!main(ctx) || !run || event.willContinue || event.awaitingAsyncWork)
      return;
    const { started, handedOff } = run;
    run = undefined;
    const last = event.messages.findLast(
      (message) => message.role === "assistant",
    );
    if (last?.role !== "assistant") return;
    const failed = last.stopReason === "error" || last.stopReason === "length";
    if (failed || last.stopReason === "aborted") dismiss();
    if (waiting) return;
    const elapsed = Date.now() - started;
    if (
      !failed &&
      (handedOff ||
        process.env.DRIP_HOOK === "attention" ||
        last.stopReason !== "stop" ||
        elapsed < 30_000)
    )
      return;
    const seconds = Math.floor(elapsed / 1000);
    const duration = [
      seconds >= 3600 && `${Math.floor(seconds / 3600)} ч`,
      seconds % 3600 >= 60 && `${Math.floor(seconds / 60) % 60} мин`,
      seconds % 60 && `${seconds % 60} с`,
    ]
      .filter(Boolean)
      .join(" ");
    const detail = failed
      ? last.stopReason === "length"
        ? "Достигнут лимит ответа"
        : "Агент остановился с ошибкой"
      : `Готово за ${duration}`;
    const args = [
      failed ? "fail" : "ok",
      "-d",
      detail,
      "--id",
      id(ctx),
      "--seconds",
      failed ? "30" : "20",
      "--sound",
      failed ? "Purr" : "Pop",
    ];
    const show = notification(ctx, args);
    enqueue(async () => {
      if (failed || (await exec(["watching"])).code === 1) await show();
    });
  });
}
