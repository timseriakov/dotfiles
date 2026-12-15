export function createRewindTmuxForkPatches({
  replaceOnce,
  insertAfter,
  insertBefore,
}) {
  function patchRewindTmuxFork(content) {
    const onSelect1905 = "\tonSelect(entryId: string, part?: number): void;\n";
    let out = insertAfter(
      content,
      content.includes(onSelect1905)
        ? onSelect1905
        : "\tonSelect(entryId: string): void;\n",
      "\tonFork?(entryId: string): void;\n",
      "rewind fork callback",
    ).content;
    out = insertAfter(
      out,
      '\t\tif (key.kind === "release") return false;\n',
      `\t\tif (
\t\t\tprops.onFork &&
\t\t\t(key.id === "shift+enter" || key.id === "ctrl+j" || (key.id === "enter" && key.raw === "\\n"))
\t\t) {
\t\t\tfork();
\t\t\treturn true;
\t\t}
`,
      "rewind Shift+Enter including legacy LF",
    ).content;
    const rewind1905 =
      "\tconst rewind = (): void => {\n\t\tconst target = filter() ? (matches().includes(selected()) ? main().turns[selected()] : undefined) : outlined();\n\t\tif (target) props.onSelect(target.entryId, target.part);\n\t};\n";
    out = insertAfter(
      out,
      content.includes(rewind1905)
        ? rewind1905
        : "\tconst rewind = (): void => {\n\t\tconst target = filter() ? (matches().includes(selected()) ? main().turns[selected()] : undefined) : outlined();\n\t\tif (target) props.onSelect(target.entryId);\n\t};\n",
      `\tconst fork = (): void => {
\t\tconst target = filter() ? (matches().includes(selected()) ? main().turns[selected()] : undefined) : outlined();
\t\tif (target) props.onFork?.(target.entryId);
\t};
`,
      "fork the outlined or filtered turn",
    ).content;
    out = replaceOnce(
      out,
      '\t\t\t\tif (act === "rewind") rewind();\n',
      '\t\t\t\tif (act === "rewind") rewind();\n\t\t\t\telse if (act === "fork") fork();\n',
      "native rewind fork action",
    ).content;
    out = insertBefore(
      out,
      '\t\t\t\t{button("cancel", "cancel", () => (filter() ? "Show all" : "Cancel"), "tui.select.cancel")}\n',
      `\t\t\t\t{() =>
\t\t\t\t\tprops.onFork ? (
\t\t\t\t\t\t<ActionButton
\t\t\t\t\t\t\tnodeKey="fork"
\t\t\t\t\t\t\tid="fork"
\t\t\t\t\t\t\tlabel={() => "Fork in tmux"}
\t\t\t\t\t\t\ttitle={() => \`Fork in tmux  \${keyTitle("shift+enter")}\`}
\t\t\t\t\t\t\tkeys={kbdOf("shift+enter")}
\t\t\t\t\t\t/>
\t\t\t\t\t) : null}
`,
      "rewind fork action button",
    ).content;
    out = insertAfter(
      out,
      '\t\t\tsideLabel: !line && columns().length > 0 ? "branches" : "user turns",\n',
      "\t\t\tfork: props.onFork !== undefined,\n",
      "rewind terminal fork fact",
    ).content;
    out = insertAfter(
      out,
      '\t\t\t\t{hint([["left"], ["right"]], () =>\n\t\t\t\t\tfilter() ? "user turns" : columns().length > 0 ? "branches" : "user turns",\n\t\t\t\t)}\n',
      '\t\t\t\t{() => (props.onFork ? hint([kbdOf("shift+enter")], () => "fork in tmux") : null)}\n',
      "rewind terminal fork hint",
    ).content;
    return out;
  }

  function patchRewindTmuxTermHint(content) {
    let out = replaceOnce(
      content,
      "\treadonly sideLabel: string;\n",
      "\treadonly sideLabel: string;\n\t/** Shift+Enter opens the outlined turn in an adjacent tmux pane. */\n\treadonly fork?: boolean;\n",
      "rewind term fork fact",
    ).content;
    out = replaceOnce(
      out,
      '\tconst rewind = `${keyLabel(theme, "enter")} rewind`;\n',
      '\tconst rewind = `${keyLabel(theme, "enter")} rewind`;\n\tconst forkHint = term.fork ? `  ${keyLabel(theme, "shift+enter")} fork in tmux` : "";\n',
      "rewind term fork hint",
    ).content;
    if (out.includes("${rewind}${forkHint}")) return out;
    const hints1930 =
      '? `${steps}  ${rewind}  ${cancel} show all`\n\t\t: `${steps}  ${keyLabel(theme, "f")} filter  ${rewind}${earlier}  ${expandKeyLabel(theme)} expand  ${cancel} cancel`;';
    if (out.includes(hints1930)) {
      return replaceOnce(
        out,
        hints1930,
        '? `${steps}  ${rewind}${forkHint}  ${cancel} show all`\n\t\t: `${steps}  ${keyLabel(theme, "f")} filter  ${rewind}${forkHint}${earlier}  ${expandKeyLabel(theme)} expand  ${cancel} cancel`;',
        "rewind term fork hints",
      ).content;
    }
    return replaceOnce(
      out,
      '? `${steps}  ${rewind}  ${cancel} show all`\n\t\t: `${steps}  ${keyLabel(theme, "f")} filter  ${rewind}  ${expandKeyLabel(theme)} expand  ${cancel} cancel`;',
      '? `${steps}  ${rewind}${forkHint}  ${cancel} show all`\n\t\t: `${steps}  ${keyLabel(theme, "f")} filter  ${rewind}${forkHint}  ${expandKeyLabel(theme)} expand  ${cancel} cancel`;',
      "rewind term fork hints",
    ).content;
  }

  function patchSessionForkLeaf(content) {
    let out = insertAfter(
      content,
      'import { type SessionTitleUpdate, serializeTitleSlot } from "./session-title-slot";\n',
      'import { parseTitleSlotFromContent } from "./session-title-slot";\nimport { sessionHeaderFromPrefix } from "./session-header-id";\n',
      "fork title readers",
    ).content;
    out = insertAfter(
      out,
      "\t\t\trepairInterruptedTail?: boolean;\n",
      "\t\t\tleafId?: string;\n",
      "forkFrom optional history boundary",
    ).content;
    out = replaceOnce(
      out,
      '\t\tconst history = sourceEntries.filter(entry => entry.type !== "session") as SessionEntry[];',
      '\t\tlet history = sourceEntries.filter(entry => entry.type !== "session") as SessionEntry[];',
      "allow forkFrom history cut",
    ).content;
    const naming = "// Name the detached fork after its lineage";
    const guard = '\t\tif ((options?.trigger ?? "fork") === "fork") {\n';
    const forkBaseLine =
      '\t\t\tconst base = (manager.#sessionName ?? "").replace(/(?: ?\\(fork \\d+\\))+$/, "");';
    const oldForkBaseLine =
      '\t\t\tconst base = (manager.#sessionName ?? "").replace(/(?: \\(fork \\d+\\))+$/, "");';
    const forkMatchLine =
      '\t\t\t\tconst match = /^(.*?)(?: \\(fork |\\(fork )(\\d+)\\)$/.exec(title ?? "");';
    const oldForkMatchLine =
      '\t\t\t\tconst match = /^(.*) \\(fork (\\d+)\\)$/.exec(title ?? "");';
    const namingBlock = `${guard}\t\t\t${naming}: suffixes from forks of forks
\t\t\t// collapse to one base, existing siblings reserve their numbers, and a
\t\t\t// nameless parent leaves the bare suffix.
${forkBaseLine}
\t\t\tconst siblings = await Promise.all(
\t\t\t\tmanager.#storage.listFilesSync(dir, "*.jsonl").map(async file => {
\t\t\t\t\ttry {
\t\t\t\t\t\tconst [head] = await manager.#storage.readTextSlices(file, 16 * 1024, 0);
\t\t\t\t\t\treturn [
\t\t\t\t\t\t\tparseTitleSlotFromContent(head)?.title,
\t\t\t\t\t\t\tsessionHeaderFromPrefix(Buffer.from(head))?.header.title,
\t\t\t\t\t\t];
\t\t\t\t\t} catch {
\t\t\t\t\t\treturn [];
\t\t\t\t\t}
\t\t\t\t}),
\t\t\t);
\t\t\tlet next = 1;
\t\t\tfor (const title of siblings.flat()) {
${forkMatchLine}
\t\t\t\tif (match && match[1] === base) next = Math.max(next, Number(match[2]) + 1);
\t\t\t}
\t\t\tmanager.#sessionName = manager.#header.title = \`\${base} (fork \${next})\`.trim();
\t\t\tmanager.#titleSource = manager.#header.titleSource = "user";
\t\t}`;
    const upgradePatterns = () => {
      out = replaceOnce(
        out,
        oldForkBaseLine,
        forkBaseLine,
        "fork lineage base without a leading space",
      ).content;
      out = replaceOnce(
        out,
        oldForkMatchLine,
        forkMatchLine,
        "fork lineage sibling without a leading space",
      ).content;
    };
    if (out.includes(naming)) {
      if (!out.includes(guard)) {
        // The previous patch named only leaf cut forks. Close that block before
        // the name and guard the name so every external fork gets a suffix.
        out = insertBefore(
          out,
          `\t\t\t${naming}`,
          `\t\t}\n${guard}`,
          "guard fork naming",
        ).content;
      }
      upgradePatterns();
      const gluedComment =
        "\t\t}\t\t// Sanitizing bumps the revision, which voids the copy; the repaired tail serializes after it.\n";
      if (out.includes(gluedComment)) {
        out = replaceOnce(
          out,
          gluedComment,
          "\t\t}\n\t\t// Sanitizing bumps the revision, which voids the copy; the repaired tail serializes after it.\n",
          "separate fork naming from sanitize comment",
        ).content;
      }
      if (out.includes("\t\tif (verbatimBody) {\n")) {
        const leafEnd = `\t\t\tmanager.#index.rebuild(manager.#entries);\n\t\t}\n${guard}`;
        const leafEndWithClear = `\t\t\tmanager.#index.rebuild(manager.#entries);\n\t\t\tverbatimBody = undefined;\n\t\t}\n${guard}`;
        if (!out.includes(leafEndWithClear)) {
          out = replaceOnce(
            out,
            leafEnd,
            leafEndWithClear,
            "clear verbatim fork body after cut",
          ).content;
        }
      }
      return out;
    }
    // 19.6.1 copies the fork body verbatim and moved the cut between rebuild and
    // that copy, so clear verbatimBody to keep the cut from being bypassed.
    const modern = out.includes(
      "\t\tmanager.#entries = history;\n\t\tmanager.#index.rebuild(history);",
    );
    out = modern
      ? replaceOnce(
          out,
          "\t\tmanager.#entries = history;\n\t\tmanager.#index.rebuild(history);",
          `\t\tmanager.#entries = history;
\t\tmanager.#index.rebuild(history);
\t\tif (options?.leafId !== undefined) {
\t\t\tif (!manager.#index.has(options.leafId)) throw new Error(\`Entry \${options.leafId} not found\`);
\t\t\tmanager.#entries = history = manager.getBranch(options.leafId).map(entry =>
\t\t\t\tentry.activeLeafId === undefined ? entry : { ...entry, activeLeafId: undefined },
\t\t\t);
\t\t\tmanager.#index.rebuild(manager.#entries);
\t\t\tverbatimBody = undefined;
\t\t}
${namingBlock}`,
          "cut independent fork and name forks by lineage",
        ).content
      : replaceOnce(
          out,
          "\t\tmanager.#index.rebuild(history);\n\t\tmanager.sanitizeLoadedOpenAIResponsesReplayMetadata();",
          `\t\tmanager.#index.rebuild(history);
\t\tif (options?.leafId !== undefined) {
\t\t\tif (!manager.#index.has(options.leafId)) throw new Error(\`Entry \${options.leafId} not found\`);
\t\t\tmanager.#entries = history = manager.getBranch(options.leafId).map(entry =>
\t\t\t\tentry.activeLeafId === undefined ? entry : { ...entry, activeLeafId: undefined },
\t\t\t);
\t\t\tmanager.#index.rebuild(manager.#entries);
\t\t}
${namingBlock}
\t\tmanager.sanitizeLoadedOpenAIResponsesReplayMetadata();`,
          "cut independent fork and name forks by lineage",
        ).content;
    return out;
  }

  function patchSessionForkFile(content) {
    // 19.4.0 already imports SessionManager as a value.
    let out = content;
    // 19.4.9 renamed the tool-call-safe leaf resolver; keep forks cut on the same entry.
    const leafHelper = content.includes("#resolveCutLeaf(")
      ? "#resolveCutLeaf"
      : "#resolveForkLeaf";
    if (
      !out.includes(
        'import { cleanupEmptyMoveSession, copySessionArtifacts, extractSessionInit, SessionManager } from "./session-manager";',
      )
    ) {
      out = replaceOnce(
        out,
        '\ttype SessionManager,\n} from "./session-manager";',
        '\tSessionManager,\n} from "./session-manager";',
        "runtime SessionManager for detached fork",
      ).content;
    }
    if (
      out.includes(
        "\t/** Create a detached entry fork while leaving this live session untouched. */",
      )
    ) {
      return out.replace(
        "leafId: this.#resolveForkLeaf(entryId),",
        `leafId: this.${leafHelper}(entryId),`,
      );
    }
    return insertBefore(
      out,
      "\t/**\n\t * Fork the current session, creating a new session file with the exact same state.\n",
      `\t/** Create a detached entry fork while leaving this live session untouched. */
\tasync createForkFile(entryId: string): Promise<string> {
\t\tconst queued = this.#enterSessionTransition(() => this.createForkFile(entryId));
\t\tif (queued) return queued;
\t\tusing _transition = this.#beginSessionTransition();
\t\tthis.#assertIdleForSnapshot("fork into a tmux pane");
\t\tconst entry = this.sessionManager.getEntry(entryId);
\t\tif (!entry || (entry.type !== "message" && entry.type !== "custom_message")) {
\t\t\tthrow new Error(\`Invalid entry ID for forking: \${entryId}\`);
\t\t}
\t\tawait this.flushToDisk();
\t\tthis.#assertIdleForSnapshot("fork into a tmux pane");
\t\tconst source = this.sessionManager.getSessionFile();
\t\tif (!source || !this.sessionManager.isSessionOnDisk()) throw new Error("Fork requires a saved session");
\t\tconst fork = await SessionManager.forkFrom(source, this.sessionManager.getCwd(), this.sessionManager.getSessionDir(), undefined, {
\t\t\tleafId: this.${leafHelper}(entryId),
\t\t\tsuppressBreadcrumb: true,
\t\t});
\t\ttry {
\t\t\treturn fork.getSessionFile()!;
\t\t} finally {
\t\t\tawait fork.close();
\t\t}
\t}

`,
      "create fork file without switching live session",
    ).content;
  }

  function patchRewindTmuxController(content) {
    let out = insertBefore(
      content,
      'import { ADVISOR_DEFAULT_TOOL_NAMES } from "../../advisor/advise-tool";\n',
      'import { resolveCliEntryCmd } from "../../subprocess/worker-client";\n',
      "fork relaunch command",
    ).content;
    const legacyWire =
      "\t\t\tonSelect: entryId => void this.#rewindFromTranscript(entryId, done),\n";
    const wire1949 =
      "\t\t\t\t\t\t\tonSelect: entryId =>\n" +
      "\t\t\t\t\t\t\t\tvoid this.#rewindTo(entryId, {\n" +
      "\t\t\t\t\t\t\t\t\tdone,\n" +
      "\t\t\t\t\t\t\t\t\treopen: () => void this.showUserMessageSelector(entryId),\n" +
      "\t\t\t\t\t\t\t\t}),\n";
    const wire1905 =
      "\t\t\t\t\t\t\tonSelect: (entryId, part) =>\n" +
      "\t\t\t\t\t\t\t\tvoid this.#rewindTo(entryId, {\n" +
      "\t\t\t\t\t\t\t\t\tdone,\n" +
      "\t\t\t\t\t\t\t\t\treopen: () => void this.showUserMessageSelector(entryId),\n" +
      "\t\t\t\t\t\t\t\t\tpart,\n" +
      "\t\t\t\t\t\t\t\t}),\n";
    const wire1951 =
      "\t\t\t\t\t\t\tonSelect: (entryId, part) =>\n" +
      "\t\t\t\t\t\t\t\tvoid this.#rewindTo(entryId, {\n" +
      "\t\t\t\t\t\t\t\t\tdone,\n" +
      "\t\t\t\t\t\t\t\t\treopen: () => void this.showUserMessageSelector({ startAt: entryId }),\n" +
      "\t\t\t\t\t\t\t\t\tpart,\n" +
      "\t\t\t\t\t\t\t\t}),\n";
    if (out.includes(wire1951)) {
      out = insertAfter(
        out,
        wire1951,
        "\t\t\t\t\t\t\tonFork: entryId => void this.#forkRewindInTmux(entryId, done),\n",
        "wire rewind tmux fork",
      ).content;
    } else if (out.includes(wire1905)) {
      out = insertAfter(
        out,
        wire1905,
        "\t\t\t\t\t\t\tonFork: entryId => void this.#forkRewindInTmux(entryId, done),\n",
        "wire rewind tmux fork",
      ).content;
    } else if (out.includes(legacyWire)) {
      out = insertAfter(
        out,
        legacyWire,
        "\t\t\tonFork: entryId => void this.#forkRewindInTmux(entryId, done),\n",
        "wire rewind tmux fork",
      ).content;
    } else {
      out = insertAfter(
        out,
        wire1949,
        "\t\t\t\t\t\t\tonFork: entryId => void this.#forkRewindInTmux(entryId, done),\n",
        "wire rewind tmux fork",
      ).content;
    }
    out = out
      .replace(
        '"tmux", "split-window", "-v", "-t", pane',
        '"tmux", "split-window", "-h", "-t", pane',
      )
      .replace(
        "Fork opened in the tmux pane below; original session unchanged",
        "Fork opened in the tmux pane beside this one; original session unchanged",
      );
    out = insertBefore(
      out,
      "\tasync #forkAt(entryId: string): Promise<void> {\n",
      `\tasync #forkRewindInTmux(entryId: string, done: () => void): Promise<void> {
\t\tdone();
\t\tconst pane = process.env.TMUX_PANE;
\t\tif (!process.env.TMUX || !pane) {
\t\t\tthis.ctx.showError("Shift+Enter fork requires tmux");
\t\t\treturn;
\t\t}
\t\tlet forkFile: string | undefined;
\t\ttry {
\t\t\tforkFile = await this.ctx.session.createForkFile(entryId);
\t\t\t// Multiple tmux command arguments execute directly, without shell interpolation.
\t\t\tconst proc = Bun.spawn([
\t\t\t\t"tmux", "split-window", "-h", "-t", pane, "-c", this.ctx.sessionManager.getCwd(),
\t\t\t\t"-e", \`PI_CODING_AGENT_DIR=\${getAgentDir()}\`,
\t\t\t\t"env", "-u", "PI_SESSION_ID", ...resolveCliEntryCmd(), "--session", forkFile,
\t\t\t], { stdin: "ignore", stdout: "ignore", stderr: "pipe" });
\t\t\tconst [code, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
\t\t\tif (code !== 0) throw new Error(stderr.trim() || \`tmux exited \${code}\`);
\t\t\tthis.ctx.showStatus("Fork opened in the tmux pane beside this one; original session unchanged");
\t\t} catch (error) {
\t\t\tconst message = error instanceof Error ? error.message : String(error);
\t\t\tthis.ctx.showError(forkFile ? \`\${message} · Fork saved: \${forkFile}\` : message);
\t\t}
\t}

`,
      "open rewind fork in vertical tmux split",
    ).content;
    return out;
  }

  return {
    patchRewindTmuxFork,
    patchRewindTmuxTermHint,
    patchSessionForkLeaf,
    patchSessionForkFile,
    patchRewindTmuxController,
  };
}
