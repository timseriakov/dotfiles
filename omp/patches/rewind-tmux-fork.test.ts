import { expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { createRewindTmuxForkPatches } from "./rewind-tmux-fork.mjs";
import { SessionManager } from "../../../../.bun/install/global/node_modules/@oh-my-pi/pi-coding-agent/src/session/session-manager.ts";
import { createTestTerminal } from "../../../../.bun/install/global/node_modules/@oh-my-pi/pi-tui/src/testing/terminal.ts";

const packages = join(homedir(), ".bun/install/global/node_modules/@oh-my-pi");
const agent = join(packages, "pi-coding-agent/src");

function replaceOnce(
  content: string,
  before: string,
  after: string,
  label: string,
) {
  if (content.includes(after)) return { content };
  if (content.split(before).length !== 2)
    throw new Error(`${label}: source drift`);
  return { content: content.replace(before, () => after) };
}
const patches = createRewindTmuxForkPatches({
  replaceOnce,
  insertBefore: (
    content: string,
    anchor: string,
    text: string,
    label: string,
  ) => replaceOnce(content, anchor, text + anchor, label),
  insertAfter: (content: string, anchor: string, text: string, label: string) =>
    replaceOnce(content, anchor, anchor + text, label),
});

test("all five source patches are anchored and idempotent", async () => {
  for (const [path, patch] of [
    [
      join(agent, "ui/overlays/pickers/rewind-selector.tsx"),
      patches.patchRewindTmuxFork,
    ],
    [
      join(agent, "ui/styles/pickers/rewind.ts"),
      patches.patchRewindTmuxTermHint,
    ],
    [join(agent, "session/session-manager.ts"), patches.patchSessionForkLeaf],
    [join(agent, "session/agent-session.ts"), patches.patchSessionForkFile],
    [
      join(agent, "modes/controllers/selector-controller.ts"),
      patches.patchRewindTmuxController,
    ],
  ] as const) {
    const once = patch(await readFile(path, "utf8"));
    expect(patch(once)).toBe(once);
    expect(() => patch("")).toThrow();
  }
});

test("fork pane relaunches this build at the session cwd without the parent session id", async () => {
  const out = patches.patchRewindTmuxController(
    await readFile(
      join(agent, "modes/controllers/selector-controller.ts"),
      "utf8",
    ),
  );
  expect(out).toContain(
    "onFork: entryId => void this.#forkRewindInTmux(entryId, done)",
  );
  expect(out).toContain('"-c", this.ctx.sessionManager.getCwd()');
  expect(out).toContain(
    '"env", "-u", "PI_SESSION_ID", ...resolveCliEntryCmd(), "--session", forkFile',
  );
  expect(out).toContain(
    'import { resolveCliEntryCmd } from "../../subprocess/worker-client";',
  );
  expect(out).toContain("PI_CODING_AGENT_DIR=");
  expect(out).not.toContain('"fish"');
});

test("19.4.9 rewind controller wires the tmux fork on its rewindTo selector", () => {
  const base = [
    'import { ADVISOR_DEFAULT_TOOL_NAMES } from "../../advisor/advise-tool";',
    "\t\t\t\t\t\t\tonSelect: entryId =>",
    "\t\t\t\t\t\t\t\tvoid this.#rewindTo(entryId, {",
    "\t\t\t\t\t\t\t\t\tdone,",
    "\t\t\t\t\t\t\t\t\treopen: () => void this.showUserMessageSelector(entryId),",
    "\t\t\t\t\t\t\t\t}),",
    "\t\t\t\t\t\t\tonCancel: done,",
    "\tasync #forkAt(entryId: string): Promise<void> {",
    "\t}",
  ].join("\n");
  const out = patches.patchRewindTmuxController(base);
  expect(out).toContain(
    "\t\t\t\t\t\t\tonFork: entryId => void this.#forkRewindInTmux(entryId, done)",
  );
  expect(patches.patchRewindTmuxController(out)).toBe(out);
  expect(() => patches.patchRewindTmuxController("")).toThrow();
});

const user = (text: string) => ({
  role: "user" as const,
  content: [{ type: "text" as const, text }],
  timestamp: 1,
});

test("independent fork ends at selection, copies artifacts, preserves source and rejects an invalid cut", async () => {
  const root = await mkdtemp(join(tmpdir(), "omp-rewind-fork-"));
  const source = SessionManager.create(root, join(root, "sessions"));
  let fork: InstanceType<typeof SessionManager> | undefined;
  try {
    const chosen = source.appendMessage(user("chosen turn"));
    const future = source.appendMessage(user("must not leak"));
    const sourceFile = source.getSessionFile()!;
    await source.ensureOnDisk();
    await source.flush();
    await mkdir(source.getArtifactsDir()!, { recursive: true });
    await writeFile(
      join(source.getArtifactsDir()!, "1.log"),
      "kept tool result",
    );
    const before = await readFile(sourceFile, "utf8");
    fork = await SessionManager.forkFrom(
      sourceFile,
      root,
      source.getSessionDir(),
      undefined,
      {
        leafId: chosen,
        suppressBreadcrumb: true,
      },
    );
    expect(fork.getSessionFile()).not.toBe(sourceFile);
    expect(fork.getSessionId()).not.toBe(source.getSessionId());
    expect(await readFile(join(fork.getArtifactsDir()!, "1.log"), "utf8")).toBe(
      "kept tool result",
    );
    expect(fork.getBranch().map((e: { id: string }) => e.id)).toEqual([chosen]);
    expect(fork.getEntries().some((e: { id: string }) => e.id === future)).toBe(
      false,
    );
    expect(source.getLeafId()).toBe(future);
    expect(await readFile(sourceFile, "utf8")).toBe(before);
    await expect(
      SessionManager.forkFrom(
        sourceFile,
        root,
        source.getSessionDir(),
        undefined,
        {
          leafId: "does-not-exist",
          suppressBreadcrumb: true,
        },
      ),
    ).rejects.toThrow("not found");
  } finally {
    await fork?.close();
    await source.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("detached forks get unique lineage names and never rename the parent", async () => {
  const root = await mkdtemp(join(tmpdir(), "omp-rewind-fork-names-"));
  const sessions = join(root, "sessions");
  const parent = SessionManager.create(root, sessions);
  const forks: InstanceType<typeof SessionManager>[] = [];
  const forkAt = async (source: string, leafId: string) => {
    const fork = await SessionManager.forkFrom(
      source,
      root,
      sessions,
      undefined,
      {
        leafId,
        suppressBreadcrumb: true,
      },
    );
    forks.push(fork);
    return fork;
  };
  try {
    const chosen = parent.appendMessage(user("chosen turn"));
    await parent.ensureOnDisk();
    await parent.setSessionName("Named parent", "user");
    await parent.flush();
    const source = parent.getSessionFile()!;

    const first = await forkAt(source, chosen);
    expect(first.getSessionName()).toBe("Named parent (fork 1)");
    const second = await forkAt(source, chosen);
    expect(second.getSessionName()).toBe("Named parent (fork 2)");
    // A fork of a fork keeps the root base and takes the next free number.
    const nested = await forkAt(first.getSessionFile()!, chosen);
    expect(nested.getSessionName()).toBe("Named parent (fork 3)");
    // A user rename changes only the title slot; its number still counts.
    await second.setSessionName("Named parent (fork 5)", "user");
    const afterRename = await forkAt(source, chosen);
    expect(afterRename.getSessionName()).toBe("Named parent (fork 6)");
    expect(parent.getSessionName()).toBe("Named parent");

    const header = (await readFile(nested.getSessionFile()!, "utf8"))
      .split("\n")
      .map((line) => {
        try {
          return JSON.parse(line) as { type?: string; title?: string };
        } catch {
          return undefined;
        }
      })
      .find((entry) => entry?.type === "session");
    expect(header?.title).toBe("Named parent (fork 3)");
  } finally {
    for (const fork of forks) await fork.close();
    await parent.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("full forks name by lineage while transfer and tan forks keep their title", async () => {
  const root = await mkdtemp(join(tmpdir(), "omp-full-fork-names-"));
  const sessions = join(root, "sessions");
  const parent = SessionManager.create(root, sessions);
  const forks: InstanceType<typeof SessionManager>[] = [];
  try {
    const chosen = parent.appendMessage(user("turn"));
    await parent.ensureOnDisk();
    await parent.setSessionName("Native parent", "user");
    await parent.flush();
    const source = parent.getSessionFile()!;

    const fullFork = await SessionManager.forkFrom(
      source,
      root,
      sessions,
      undefined,
      {
        trigger: "fork",
      },
    );
    forks.push(fullFork);
    expect(fullFork.getSessionName()).toBe("Native parent (fork 1)");

    const defaultTrigger = await SessionManager.forkFrom(
      source,
      root,
      sessions,
      undefined,
      {},
    );
    forks.push(defaultTrigger);
    expect(defaultTrigger.getSessionName()).toBe("Native parent (fork 2)");

    const transfer = await SessionManager.forkFrom(
      source,
      root,
      sessions,
      undefined,
      {
        trigger: "transfer",
      },
    );
    forks.push(transfer);
    expect(transfer.getSessionName()).toBe("Native parent");

    const tan = await SessionManager.forkFrom(
      source,
      root,
      sessions,
      undefined,
      {
        trigger: "tan",
      },
    );
    forks.push(tan);
    expect(tan.getSessionName()).toBe("Native parent");

    const leaf = await SessionManager.forkFrom(
      source,
      root,
      sessions,
      undefined,
      {
        leafId: chosen,
        suppressBreadcrumb: true,
      },
    );
    forks.push(leaf);
    expect(leaf.getSessionName()).toBe("Native parent (fork 3)");
    expect(parent.getSessionName()).toBe("Native parent");
  } finally {
    for (const fork of forks) await fork.close();
    await parent.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("a nameless parent leaves only the fork suffix", async () => {
  const root = await mkdtemp(join(tmpdir(), "omp-rewind-fork-anon-"));
  const sessions = join(root, "sessions");
  const parent = SessionManager.create(root, sessions);
  const forks: InstanceType<typeof SessionManager>[] = [];
  const forkAt = async (leafId: string, source = parent.getSessionFile()!) => {
    const fork = await SessionManager.forkFrom(
      source,
      root,
      sessions,
      undefined,
      { leafId, suppressBreadcrumb: true },
    );
    forks.push(fork);
    return fork;
  };
  try {
    const chosen = parent.appendMessage(user("anonymous turn"));
    await parent.ensureOnDisk();
    await parent.flush();
    const first = await forkAt(chosen);
    expect(first.getSessionName()).toBe("(fork 1)");
    expect((await forkAt(chosen)).getSessionName()).toBe("(fork 2)");
    expect(
      (await forkAt(chosen, first.getSessionFile()!)).getSessionName(),
    ).toBe("(fork 3)");
    expect(parent.getSessionName()).toBeUndefined();
  } finally {
    for (const fork of forks) await fork.close();
    await parent.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("rewind fork launches a ready child OMP at the chosen cut and closes the picker", async () => {
  if (!Bun.which("tmux")) return;
  const cwd = process.cwd();
  const root = await mkdtemp(join(tmpdir(), "omp-rewind-e2e-"));
  const socket = join(root, "tmux.sock");
  const session = SessionManager.create(cwd, join(root, "sessions"));
  const first = session.appendMessage(user("first turn"));
  const second = session.appendMessage(user("second turn"));
  const sourceFile = session.getSessionFile()!;
  const sourceId = session.getSessionId();
  await session.ensureOnDisk();
  await session.setSessionName("e2e parent", "user");
  await session.flush();
  await session.close();
  const tmux = (...args: string[]) =>
    execFileSync("tmux", ["-S", socket, ...args], { encoding: "utf8" });
  try {
    tmux(
      "new-session",
      "-d",
      "-s",
      "e2e",
      "-x",
      "160",
      "-y",
      "45",
      "-c",
      cwd,
      "env",
      `PI_CODING_AGENT_DIR=${join(homedir(), ".omp/agent")}`,
      process.execPath,
      join(packages, "pi-coding-agent/dist/cli.js"),
      "--session",
      sourceFile,
    );
    const parent = tmux("list-panes", "-F", "#{pane_id}")
      .trim()
      .split("\n")[0]!;
    const capture = (pane = parent) =>
      tmux("capture-pane", "-p", "-t", pane).replace(/\s+/g, " ");
    const waitFor = async (
      read: () => string | string[] | undefined,
      what: string,
    ) => {
      const deadline = Date.now() + 45_000;
      while (Date.now() < deadline) {
        const value = read();
        if (value) return value;
        // A real OMP TUI paints on its own clock; polling is the only signal.
        await Bun.sleep(200);
      }
      throw new Error(`timed out waiting for ${what}: ${capture()}`);
    };
    await waitFor(
      () => (capture().includes("Welcome from Oh My Pi") ? "ready" : undefined),
      "the parent OMP",
    );
    tmux("send-keys", "-t", parent, "-l", "/rewind");
    tmux("send-keys", "-t", parent, "Enter");
    await waitFor(
      () => (capture().includes("fork in tmux") ? "picker" : undefined),
      "the rewind picker",
    );
    // The outline starts on the latest turn; step to the first one.
    tmux("send-keys", "-t", parent, "Up");
    await waitFor(
      () => (capture().includes("1/2") ? "first" : undefined),
      "the first turn outlined",
    );
    tmux(
      "send-keys",
      "-t",
      parent,
      "-H",
      "1b",
      "5b",
      "31",
      "33",
      "3b",
      "32",
      "75",
    );
    const rows = (await waitFor(() => {
      const panes = tmux("list-panes", "-F", "#{pane_id} #{pane_pid}")
        .trim()
        .split("\n");
      return panes.length > 1 ? panes : undefined;
    }, "the forked pane")) as string[];
    const [childPane, childPid] = rows
      .find((row) => !row.startsWith(`${parent} `))!
      .split(" ");
    expect(capture()).not.toContain("fork in tmux");
    expect(capture()).toContain("Fork opened");
    await waitFor(
      () => (capture(childPane!).includes("first turn") ? "child" : undefined),
      "the child OMP",
    );
    expect(capture(childPane!)).not.toContain("second turn");
    const command = execFileSync("ps", ["-o", "command=", "-p", childPid!], {
      encoding: "utf8",
    }).trim();
    expect(command).toContain("dist/cli.js");
    expect(command).toContain("--session");
    expect(command).not.toContain("fish");
    const forkFile = /--session (\S+)/.exec(command)?.[1];
    expect(forkFile).toBeDefined();
    expect(forkFile).not.toBe(sourceFile);
    const entries = (await readFile(forkFile!, "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(entries.find((entry) => entry.type === "session")?.title).toBe(
      "e2e parent (fork 1)",
    );
    expect(entries.filter((entry) => entry.type === "message").at(-1)?.id).toBe(
      first,
    );
    expect(
      entries.some(
        (entry) => entry.type === "session" && entry.id === sourceId,
      ),
    ).toBe(false);
    expect(
      (await readFile(sourceFile, "utf8"))
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
        .some((entry) => entry.type === "message" && entry.id === second),
    ).toBe(true);
  } finally {
    try {
      tmux("kill-server");
    } catch {}
    await rm(root, { recursive: true, force: true });
  }
}, 90_000);

test("Shift+Enter forks the outlined or filtered turn; ordinary Enter still rewinds", async () => {
  const sourcePath = join(agent, "ui/overlays/pickers/rewind-selector.tsx");
  const patchedPath = join(
    agent,
    "ui/overlays/pickers",
    `rewind-selector.fork-test-${process.pid}-${Date.now()}.tsx`,
  );
  await writeFile(
    patchedPath,
    patches.patchRewindTmuxFork(await readFile(sourcePath, "utf8")),
  );
  try {
    // Runtime-selected temp copy: the patch must be applied before import.
    const RewindSelector = (await import(patchedPath)).RewindSelector as (
      props: Record<string, unknown>,
    ) => never;
    const entries = [
      {
        type: "message",
        id: "first",
        parentId: null,
        timestamp: "2026-11-23T00:00:00Z",
        message: user("first turn"),
      },
      {
        type: "message",
        id: "second",
        parentId: "first",
        timestamp: "2026-11-23T00:00:01Z",
        message: user("second turn"),
      },
    ];
    const forks: string[] = [];
    const rewinds: string[] = [];
    const term = createTestTerminal(
      () => ({
        dock: RewindSelector({
          entries,
          terminalRows: () => 24,
          onSelect: (id: string) => rewinds.push(id),
          onCancel: () => {},
          onFork: (id: string) => forks.push(id),
        }),
      }),
      { columns: 120, rows: 30 },
    );
    try {
      const dock = term.surface.dock();
      expect(dock).toHaveLength(1);
      term.surface.focus(dock[0]!);

      term.press("shift+enter");
      expect(forks).toEqual(["second"]);
      expect(rewinds).toEqual([]);

      term.press("enter");
      expect(rewinds).toEqual(["second"]);

      term.press("ctrl+j");
      expect(forks).toEqual(["second", "second"]);

      // Legacy terminals send Shift+Enter as a bare LF.
      term.press("enter", { text: "\n" });
      expect(forks).toEqual(["second", "second", "second"]);

      term.press("f");
      term.type("first");
      term.press("enter");
      expect(rewinds.at(-1)).toBe("first");
      term.press("shift+enter");
      expect(forks.at(-1)).toBe("first");

      term.type("zzz");
      const forksBeforeNoMatch = forks.length;
      term.press("shift+enter");
      expect(forks).toHaveLength(forksBeforeNoMatch);
    } finally {
      term.dispose();
    }
  } finally {
    await rm(patchedPath, { force: true });
  }
});
