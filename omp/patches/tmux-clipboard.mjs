// A pane can outlive the SSH client that supplied its environment.
export function localClients(windowId, clients, processes) {
  if (!/^@\d+$/.test(windowId)) return false;
  const tree = new Map(
    processes
      .trim()
      .split("\n")
      .map((line) => {
        const [pid, parent, ...command] = line.trim().split(/\s+/);
        return [
          pid,
          { parent, name: command.join(" ").split("/").pop() || "" },
        ];
      }),
  );
  let visible = false;
  for (const line of clients.trim().split("\n")) {
    const [pid, id] = line.split(" ");
    if (!/^@\d+$/.test(id)) return false;
    if (id !== windowId) continue;
    visible = true;
    let proc = tree.get(pid);
    for (let depth = 0; proc && depth < 16; depth++) {
      if (/^(kitty|alacritty)$/i.test(proc.name)) break;
      if (!/^(tmux|login|fish|bash|zsh|sh)$/.test(proc.name)) return false;
      proc = tree.get(proc.parent);
    }
    if (!proc || !/^(kitty|alacritty)$/i.test(proc.name)) return false;
  }
  return visible;
}

export function patchTmuxClipboard(content, { replaceAny }) {
  const anchor = 'import { isSsh } from "@oh-my-pi/pi-tui/driver/mux/detect";';
  const source = replaceAny(
    content,
    [anchor],
    `${anchor}
import { execFileSync as clipboardExec } from "node:child_process";
${localClients.toString().replace("windowId, clients, processes", "windowId: string, clients: string, processes: string")}`,
    "tmux clipboard clients",
  ).content;
  return replaceAny(
    source,
    ["\treturn !isSsh(env);"],
    `\tif (process.platform !== "darwin" || !env.TMUX || !env.TMUX_PANE) return !isSsh(env);
\ttry {
\t\tconst opts = { encoding: "utf8" as const, timeout: 300, stdio: "pipe" as const };
\t\tconst windowId = clipboardExec("tmux", ["display-message", "-p", "-t", env.TMUX_PANE, "#{window_id}"], opts).trim();
\t\tconst clients = clipboardExec("tmux", ["list-clients", "-F", "#{client_pid} #{window_id}"], opts);
\t\treturn localClients(windowId, clients, clipboardExec("/bin/ps", ["-axo", "pid=,ppid=,comm="], opts));
\t} catch {
\t\treturn false;
\t}`,
    "detect local tmux clipboard at paste time",
  ).content;
}
