/** OMP 19.2 status line + band composer: Starship-minimal status above the prompt. */
export function createStatusBandPatches(ctx) {
  const { replaceAny, replaceOnce } = ctx;

  function patchStatusLineTypes(content) {
    return replaceAny(
      content,
      [
        "\tpath?: { abbreviate?: boolean; maxLength?: number; stripWorkPrefix?: boolean };",
        "\tpath?: { abbreviate?: boolean; maxLength?: number; stripWorkPrefix?: boolean; lastSegment?: boolean };",
        '\tpath?: { abbreviate?: boolean; maxLength?: number; stripWorkPrefix?: boolean; truncate?: "start" | "end" };',
        '\tpath?: { abbreviate?: boolean; maxLength?: number; stripWorkPrefix?: boolean; truncate?: "start" | "end"; lastSegment?: boolean };',
      ],
      '\tpath?: { abbreviate?: boolean; maxLength?: number; stripWorkPrefix?: boolean; truncate?: "start" | "end"; lastSegment?: boolean };',
      "status line path.lastSegment option",
    ).content;
  }

  function patchStatusFormat(content) {
    return replaceAny(
      content,
      [
        `/** How full the context window reads. */
export type ContextLevel = "normal" | "warning" | "purple" | "error";

/** Level thresholds: a level starts at its percent or its token count, whichever comes first. */
const CONTEXT_LEVELS: readonly { level: ContextLevel; percent: number; tokens: number }[] = [
	{ level: "error", percent: 90, tokens: 500_000 },
	{ level: "purple", percent: 70, tokens: 270_000 },
	{ level: "warning", percent: 50, tokens: 150_000 },
];

export function contextLevel(percent: number, window: number): ContextLevel {
	if (!Number.isFinite(percent) || percent <= 0) return "normal";
	for (const { level, percent: atPercent, tokens } of CONTEXT_LEVELS) {
		const start = Number.isFinite(window) && window > 0 ? Math.min(atPercent, (tokens / window) * 100) : atPercent;
		if (percent >= start) return level;
	}
	return "normal";
}

/** Theme color of a context level. */
export function contextColor(level: ContextLevel): string {
	switch (level) {
		case "error":
			return "error";
		case "purple":
			return "thinkingHigh";
		case "warning":
			return "warning";
		default:
			return "statusLineContext";
	}
}`,
        `/** How full the context window reads. */
export type ContextLevel = "normal" | "warning" | "error";

/** Level thresholds by percentage of the window: 50% warns, 80% errors. */
const CONTEXT_LEVELS: readonly { level: ContextLevel; percent: number }[] = [
	{ level: "error", percent: 80 },
	{ level: "warning", percent: 50 },
];

export function contextLevel(percent: number, _window: number): ContextLevel {
	if (!Number.isFinite(percent) || percent <= 0) return "normal";
	for (const { level, percent: atPercent } of CONTEXT_LEVELS) {
		if (percent >= atPercent) return level;
	}
	return "normal";
}

/** Theme color of a context level. */
export function contextColor(level: ContextLevel): string {
	switch (level) {
		case "error":
			return "error";
		case "warning":
			return "warning";
		default:
			return "statusLineContext";
	}
}`,
      ],
      `/** How full the context window reads. */
export type ContextLevel = "normal" | "purple" | "warning" | "error";

/** Context color thresholds: 15% purple, 21% yellow, above 41% red. */
export function contextLevel(percent: number, _window: number): ContextLevel {
	if (!Number.isFinite(percent) || percent <= 0) return "normal";
	if (percent > 41) return "error";
	if (percent >= 21) return "warning";
	if (percent >= 15) return "purple";
	return "normal";
}

/** Theme color of a context level. */
export function contextColor(level: ContextLevel): string {
	switch (level) {
		case "error":
			return "error";
		case "purple":
			return "thinkingHigh";
		case "warning":
			return "warning";
		default:
			return "statusLineContext";
	}
}`,
      "status context threshold sequence",
    ).content;
  }

  function patchStatusSegments(content) {
    let out = content;
    out = out.replace(
      '\t\tconst base = path.basename(facts.cwd) || facts.cwd;\n\t\tconst label = base === "urban-prime-mono" ? "upm" : base === "qutebrowser" ? "qt" : base;',
      "\t\tconst label = path.basename(facts.cwd) || facts.cwd;",
    );
    out = replaceOnce(
      out,
      'import { pathToFileURL } from "node:url";',
      'import * as path from "node:path";\nimport { pathToFileURL } from "node:url";',
      "status segments path import",
    ).content;
    out = replaceOnce(
      out,
      '\tconst s = "statusLinePath";\n\tif (strip && facts.worktree) {',
      '\tconst s = "statusLinePath";\n\tif (opts.lastSegment) {\n\t\tconst label = path.basename(facts.cwd) || facts.cwd;\n\t\tconst out = view(input, [span(label, s)], [{ t: label, s, href }]);\n\t\treturn { ...out, look: { ...out.look, truncate: "start" } };\n\t}\n\tif (strip && facts.worktree) {',
      "status path last segment only",
    ).content;
    out = replaceOnce(
      out,
      "\t\tconst label = path.basename(facts.cwd) || facts.cwd;",
      '\t\tconst base = path.basename(facts.cwd) || facts.cwd;\n\t\tconst label = base === "urban-prime-mono" ? "upm" : base === "qutebrowser" ? "qt" : base;',
      "status path project aliases",
    ).content;
    out = replaceOnce(
      out,
      '\tconst labels = { insert: "INSERT", normal: "NORMAL", visual: "VISUAL", "visual-line": "V-LINE", replace: "REPLACE" };',
      '\tconst labels = { insert: "I", normal: "N", visual: "V", "visual-line": "VL", replace: "R" };',
      "status vim compact labels",
    ).content;
    const modelPieces1930 = `\tconst pieces: LookPiece[] = [];\n\tif (thinking.length > 0 && compact) {\n\t\tconst resolved = facts.autoThinking ? facts.autoResolvedLevel : undefined;`;
    if (out.includes('{ t: "via ", s: "text" }')) {
      // Already patched.
    } else if (out.includes(modelPieces1930)) {
      out = replaceOnce(
        out,
        modelPieces1930,
        `\tconst pieces: LookPiece[] = [{ t: "via ", s: "text" }];\n\tif (thinking.length > 0 && compact) {\n\t\tconst resolved = facts.autoThinking ? facts.autoResolvedLevel : undefined;`,
        "status model via prefix",
      ).content;
      out = replaceOnce(
        out,
        "\tconst spans: TspSpan[] = [span(name, native)];",
        '\tconst spans: TspSpan[] = [span("via ", "text"), span(name, native)];',
        "status model via prefix",
      ).content;
    } else {
      out = replaceOnce(
        out,
        '\tconst pieces: LookPiece[] = [\n\t\tthinking.length > 0 && compact ? { ...thinking[0], lead: true, space: "after" } : { icon: "model", s: look },\n\t\t{ t: name, s: look },\n\t];\n\tconst spans: TspSpan[] = [span(name, native)];',
        '\tconst pieces: LookPiece[] = [\n\t\t{ t: "via ", s: "text" },\n\t\tthinking.length > 0 && compact ? { ...thinking[0], lead: true, space: "after" } : { icon: "model", s: look },\n\t\t{ t: name, s: look },\n\t];\n\tconst spans: TspSpan[] = [span("via ", "text"), span(name, native)];',
        "status model via prefix",
      ).content;
    }
    out = replaceAny(
      out,
      [
        'function contextSeg(input: SegInput): SegView {\n\tconst { facts } = input;\n\tconst { percent, window, tokens } = facts.context;\n\tconst level = contextLevel(percent ?? 0, window);\n\tconst color = contextColor(level);\n\tconst text = percent === null && window > 0 ? formatNumber(window) : formatContextUsage(percent, window, tokens);\n\tconst spans: TspSpan[] = [span(text, color)];\n\tconst pieces: LookPiece[] = [{ icon: "context" }, { t: text, s: color }];\n\tif (facts.autoCompact) {\n\t\tconst speculation = facts.speculation ?? "idle";\n\t\tconst lit = speculation !== "idle";\n\t\tpieces.push({ icon: "auto", s: lit ? lookAccent(input, "accent") : color, space: "before", bare: true });\n\t\tconst auto: TspSpan = { t: ` ${glyph(input, "icon.auto")}`, s: lit ? nativeAccent(input, "accent") : color };\n\t\tspans.push(speculation === "running" ? { ...auto, fx: "pulse" } : auto);\n\t}\n\treturn view(input, spans, pieces, "context", contextTone(level));\n}',
        'function contextSeg(input: SegInput): SegView {\n\tconst { facts } = input;\n\tconst { percent, window, tokens } = facts.context;\n\tconst level = contextLevel(percent ?? 0, window);\n\tconst color = contextColor(level);\n\tconst text = percent === null && window > 0 ? formatNumber(window) : formatContextUsage(percent, window, tokens);\n\tconst spans: TspSpan[] = [span(text, color)];\n\tconst pieces: LookPiece[] = [{ icon: "context" }, { t: text, s: color }];\n\tif (facts.autoCompact) {\n\t\tconst speculation = facts.speculation ?? "idle";\n\t\tconst lit = speculation !== "idle";\n\t\tpieces.push({ icon: "auto", s: lit ? lookAccent(input, "accent") : color, space: "before", bare: true });\n\t\tconst auto: TspSpan = { t: ` ${glyph(input, "icon.auto")}`, s: lit ? nativeAccent(input, "accent") : color };\n\t\tspans.push(speculation === "running" ? { ...auto, fx: "pulse" } : auto);\n\t}\n\tif (facts.pendingCompaction) {\n\t\t// A compaction is queued for the next send (the gauge marks its target instead when it carries the context).\n\t\tconst shrink = ` ${glyph(input, "context.shrink")}`;\n\t\tspans.push(span(shrink, "accent"));\n\t\tpieces.push({ t: shrink, s: "accent" });\n\t}\n\treturn view(input, spans, pieces, "context", contextTone(level));\n}',
      ],
      "function contextSeg(input: SegInput): SegView {\n\tconst { facts } = input;\n\tconst { percent, window, tokens } = facts.context;\n\tconst level = contextLevel(percent ?? 0, window);\n\tconst color = contextColor(level);\n\tconst text = percent === null && window > 0 ? formatNumber(window) : formatContextUsage(percent, window, tokens);\n\treturn view(input, [span(text, color)], [{ t: text, s: color }], undefined, contextTone(level));\n}",
      "status context plain text",
    ).content;
    return out;
  }

  function patchStatusNarrowLabels(content) {
    return replaceOnce(
      content,
      "\tconst row = new LookPainter(cx, look.title).row(look, cx.width);",
      '\tconst narrow = cx.width <= 80;\n\tconst pieces = narrow ? look.pieces.filter(piece =>\n\t\t!(node.key() === "model" && "t" in piece && piece.t === "via ") &&\n\t\t!(node.key() === "git" && "icon" in piece && piece.icon === "branch")\n\t) : look.pieces;\n\tconst row = new LookPainter(cx, look.title).row({ ...look, pieces }, cx.width);',
      "status narrow model and branch labels",
    ).content;
  }

  function patchStatusFit(content) {
    let out = replaceOnce(
      content,
      "function groupWidth(slots: readonly FittedSeg[], sepWidth: number): number {",
      "function groupWidth(slots: readonly FittedSeg[], sepWidth: number, padding = 2): number {",
      "status fit group padding parameter",
    ).content;
    out = replaceOnce(
      out,
      "let width = 2 + (slots.length - 1) * (sepWidth + 2);",
      "let width = padding + (slots.length - 1) * (sepWidth + padding);",
      "status fit measured padding",
    ).content;
    out = replaceOnce(
      out,
      "\treadonly separatorWidth: number;\n\t/** Groups to keep",
      "\treadonly separatorWidth: number;\n\treadonly groupPadding?: number;\n\t/** Groups to keep",
      "status fit optional padding",
    ).content;
    out = replaceOnce(
      out,
      "groupWidth(left, sepWidth)",
      "groupWidth(left, sepWidth, options.groupPadding)",
      "status fit left padding",
    ).content;
    return replaceOnce(
      out,
      "groupWidth(right, sepWidth)",
      "groupWidth(right, sepWidth, options.groupPadding)",
      "status fit right padding",
    ).content;
  }

  function patchStatusPriorities(content) {
    return replaceOnce(
      content,
      "priority: elastic ? rightCount + left.length + 2 : rightCount + 1 + (left.length - index),",
      'priority: elastic ? rightCount + left.length + 2 : id === "context_pct" ? rightCount + left.length + 1 : rightCount + 1 + (left.length - index),',
      "status context priority",
    ).content;
  }

  function patchStatusTop(content) {
    let out = content.replace(
      "\tconst segs = look.segs;",
      '\tlet segs = look.segs;\n\tif (band) segs = segs.filter(seg => seg.key() !== "session_name");',
    );
    out = replaceOnce(
      out,
      "\tconst fit = fitStatus(cx, segs, {\n\t\tseparatorWidth: visibleWidth(sep.left),",
      "\tconst fit = fitStatus(cx, segs, {\n\t\tgroupPadding: band ? 0 : 2,\n\t\tseparatorWidth: visibleWidth(sep.left),",
      "status band exact fit",
    ).content;
    out = replaceOnce(
      out,
      '\tconst bg = look.transparent ? BG_DEFAULT : bgSgr(theme, "statusLineBg");\n\tconst caps = sep.caps && !look.transparent ? sep.caps : undefined;',
      '\tconst bg = look.transparent || band ? BG_DEFAULT : bgSgr(theme, "statusLineBg");\n\tconst caps = sep.caps && !look.transparent && !band ? sep.caps : undefined;',
      "status band plain background",
    ).content;
    out = replaceOnce(
      out,
      '\tlet segs = look.segs;\n\tif (band) segs = segs.filter(seg => seg.key() !== "session_name");',
      "\tlet segs = look.segs; // Keep the session title in the band too.",
      "status band keeps session",
    ).content;
    out = out.replace(
      '" ".repeat(Math.max(1, width - fit.leftWidth - fit.rightWidth))',
      '" ".repeat(Math.max(1, width - visibleWidth(leftRow) - visibleWidth(rightRow)))',
    );
    out = replaceOnce(
      out,
      "\telse row = leftRow + gauge(look, Math.max(1, width - fit.leftWidth - fit.rightWidth), embedded, cx) + rightRow;",
      '\telse\n\t\trow =\n\t\t\tleftRow +\n\t\t\t(band\n\t\t\t\t? " ".repeat(Math.max(1, width - visibleWidth(leftRow) - visibleWidth(rightRow)))\n\t\t\t\t: gauge(look, Math.max(1, width - fit.leftWidth - fit.rightWidth), embedded, cx)) +\n\t\t\trightRow;',
      "status band plain gap",
    ).content;
    out = replaceOnce(
      out,
      'texts.length === 0 ? "" : `${bg}${fg} ${texts.join(` ${sepSgr}${separator}${fg} `)} ${RESET}`;',
      'texts.length === 0 ? "" : band ? `${bg}${fg}${texts.join(`${sepSgr}${separator}${fg}`)}${RESET}` : `${bg}${fg} ${texts.join(` ${sepSgr}${separator}${fg} `)} ${RESET}`;',
      "status band compact spacing",
    ).content;
    return out;
  }

  function patchComposerShapes(content) {
    let out = content;
    out = replaceOnce(
      out,
      '\tgutter: "╰─ ",',
      '\tgutter: " ",',
      "band prompt gutter",
    ).content;
    out = replaceOnce(
      out,
      '\trow: cx => [(cx.gutter ? cx.border(cx.gutter) : "") + cx.text + cx.pad],',
      '\trow: cx => [(cx.gutter ? cx.theme.fg("success", cx.gutter) : "") + cx.text + cx.pad],',
      "band prompt green",
    ).content;
    return out;
  }

  function patchWelcomeFrame(content) {
    let out = content;
    for (const [before, after, label] of [
      [
        "if (!options.quiet) this.showWelcome();",
        "this.showWelcome(); // Minimal welcome also in quiet mode.",
        "quiet startup welcome",
      ],
      [
        "if (this.welcomeBlock || this.#quiet()) return;",
        "if (this.welcomeBlock) return; // Quiet keeps the minimal welcome.",
        "quiet welcome guard",
      ],
      [
        "if (quiet) this.hideWelcome();\n\t\telse this.showWelcome();",
        "this.showWelcome(); // Keep quiet welcome visible.",
        "quiet welcome sync",
      ],
      [
        "\t\t\t\t// The intro repaints the card",
        '\t\t\t\tif (this.#quiet()) return <text style="strong">Welcome from Oh My Pi</text>;\n\t\t\t\t// The intro repaints the card',
        "minimal quiet welcome",
      ],
    ])
      out = replaceOnce(out, before, after, label).content;
    return out;
  }

  function patchWorkingTitle(content) {
    return replaceOnce(
      content,
      '\t#workingTitleTrailer(): string | undefined {\n\t\tif (cfgComposerShape.get(settings) !== "band") return undefined;',
      '\t#workingTitleTrailer(): string | undefined {\n\t\treturn undefined; // The session title lives in the status line only.\n\t\tif (cfgComposerShape.get(settings) !== "band") return undefined;',
      "single status session title",
    ).content;
  }

  function patchQuietWelcomeStartup(content) {
    return replaceOnce(
      content,
      "if (cfgStartupQuiet.get(settings)) this.#frame.hideWelcome();\n\t\telse this.#frame.showWelcome();",
      "this.#frame.showWelcome(); // Keep the minimal welcome in quiet mode.",
      "quiet startup keeps minimal welcome",
    ).content;
  }

  function patchSessionNameColor(content) {
    return replaceOnce(
      content,
      'pieces.push({ t: name, s: lookAccent(input, "accent") });\n\t\t\treturn view(input, [span(name)], pieces, facts.pinned ? "pin" : undefined);',
      'pieces.push({ t: name, s: "muted" });\n\t\t\treturn view(input, [span(name, "muted")], pieces, facts.pinned ? "pin" : undefined);',
      "muted session name",
    ).content;
  }

  return {
    patchStatusFormat,
    patchWorkingTitle,
    patchQuietWelcomeStartup,
    patchWelcomeFrame,
    patchStatusFit,
    patchStatusNarrowLabels,
    patchStatusPriorities,
    patchSessionNameColor,
    patchStatusLineTypes,
    patchStatusSegments,
    patchStatusTop,
    patchComposerShapes,
  };
}
