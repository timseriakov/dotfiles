import { expect, spyOn, test } from "bun:test";
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";
import drip from "../agent/extensions/drip.ts";

test.skipIf(process.platform !== "darwin")(
  "Drip notifies only for the main TUI run, not pauses or focused successes",
  async () => {
    type Handler = (
      event: Record<string, unknown>,
      context: typeof ctx,
    ) => void | Promise<void>;
    const handlers: Record<string, Handler> = {};
    const cards: string[][] = [];
    let watching = false;
    const pane = process.env.TMUX_PANE;
    process.env.TMUX_PANE = "%42";
    let session = "Настройка 󰚰 Drip";
    let windowName = "󰚰 o-up π";
    const ctx = {
      cwd: "/tmp/project",
      mode: "tui",
      hasUI: true,
      agent: { kind: "main" },
      sessionManager: {
        getSessionId: () => "test",
        getSessionName: () => session,
      },
    };
    const clock = spyOn(Date, "now").mockReturnValue(0);
    try {
      // Only the two extension API methods used by Drip are provided by this test double.
      const pi = {
        on(name: string, handler: Handler) {
          handlers[name] = handler;
        },
        async exec(command: string, args: string[]) {
          if (command === "tmux")
            return {
              code: 0,
              stdout: args.includes("%42") ? windowName : "wrong",
            };
          if (args[0] === "watching") return { code: watching ? 0 : 1 };
          cards.push(args);
          return { code: 0 };
        },
      } as unknown as ExtensionAPI;
      drip(pi);
      const finish = async (stopReason: string, willContinue = false) => {
        handlers.agent_end(
          { messages: [{ role: "assistant", stopReason }], willContinue },
          ctx,
        );
        if (!willContinue) await handlers.session_shutdown({}, ctx);
      };
      handlers.agent_start({}, { ...ctx, agent: { kind: "sub" } });
      handlers.agent_start({}, { ...ctx, mode: "print" });
      await finish("error");
      handlers.agent_start({}, ctx);
      await finish("stop");
      handlers.agent_start({}, ctx);
      clock.mockReturnValue(30_000);
      await finish("stop", true);
      expect(cards).toHaveLength(0);
      handlers.agent_start({}, ctx);
      await finish("stop");
      expect(cards[0][0]).toBe("ok");
      expect(cards[0]).toContain("Готово за 30 с");
      expect(cards[0][1]).toBe("[o-up π] Настройка Drip");
      session = " ";
      watching = true;
      handlers.agent_start({}, ctx);
      clock.mockReturnValue(70_000);
      await finish("stop");
      handlers.agent_start({}, ctx);
      await finish("aborted");
      handlers.agent_start({}, ctx);
      await finish("error");
      expect(cards[1][1]).toBe("[o-up π] project");
      windowName = "";
      handlers.tool_execution_start({ toolName: "ask", toolCallId: "q" }, ctx);
      await Promise.resolve();
      handlers.tool_execution_end({ toolCallId: "q" }, ctx);
      await handlers.session_shutdown({}, ctx);
      expect(cards.map(([kind]) => kind)).toEqual([
        "ok",
        "fail",
        "warn",
        "dismiss",
      ]);
      expect(cards.at(-1)).toEqual(["dismiss", "--id", "omp:test"]);
      watching = false;
      handlers.agent_start({}, ctx);
      const url = "https://mac.example.ts.net:4000/";
      handlers.tool_result(
        { toolName: "plannotator", details: { action: "review", url } },
        ctx,
      );
      clock.mockReturnValue(120_000);
      await finish("stop");
      expect(cards).toHaveLength(5);
      expect(cards.at(-1)).toContain(url);
      expect(cards.at(-1)?.[1]).toBe("OMP · project");
      handlers.agent_start({}, ctx);
      clock.mockReturnValue(1_120_000);
      await finish("stop");
      expect(cards.at(-1)).toContain("Готово за 16 мин 40 с");
    } finally {
      clock.mockRestore();
      if (pane === undefined) delete process.env.TMUX_PANE;
      else process.env.TMUX_PANE = pane;
    }
  },
);
