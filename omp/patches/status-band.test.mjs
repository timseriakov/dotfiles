import assert from "node:assert/strict";
import { test } from "node:test";
import { createStatusBandPatches } from "./status-band.mjs";

function replaceOnce(content, oldText, newText, label) {
  if (content.includes(newText))
    return { content, changed: false, already: true };
  assert.equal(
    content.split(oldText).length - 1,
    1,
    `Patch '${label}' expected one anchor`,
  );
  return {
    content: content.replace(oldText, () => newText),
    changed: true,
    already: false,
  };
}

function replaceAny(content, alternatives, newText, label) {
  if (content.includes(newText))
    return { content, changed: false, already: true };
  const oldText = alternatives.find(
    (candidate) => content.split(candidate).length - 1 === 1,
  );
  assert.ok(oldText, `Patch '${label}' expected one anchor`);
  return {
    content: content.replace(oldText, () => newText),
    changed: true,
    already: false,
  };
}

const patch = createStatusBandPatches({ replaceOnce, replaceAny });

const segmentsSource = `import { pathToFileURL } from "node:url";
function pathSeg(input: SegInput): SegView {
	const { facts } = input;
	const opts = input.options.path ?? {};
	const strip = opts.stripWorkPrefix !== false;
	const max = opts.maxLength ?? 40;
	const href = pathToFileURL(facts.cwd).href;
	const s = "statusLinePath";
	if (strip && facts.worktree) {
		return { spans: [], look: { pieces: [] } };
	}
	return { spans: [], look: { pieces: [] } };
}
function vimSeg(input: SegInput): SegView | null {
	const labels = { insert: "INSERT", normal: "NORMAL", visual: "VISUAL", "visual-line": "V-LINE", replace: "REPLACE" };
	return null;
}
function modelSeg(input: SegInput): SegView {
	const pieces: LookPiece[] = [
		thinking.length > 0 && compact ? { ...thinking[0], lead: true, space: "after" } : { icon: "model", s: look },
		{ t: name, s: look },
	];
	const spans: TspSpan[] = [span(name, native)];
	return { spans, look: { pieces } };
}
function contextSeg(input: SegInput): SegView {
	const { facts } = input;
	const { percent, window, tokens } = facts.context;
	const level = contextLevel(percent ?? 0, window);
	const color = contextColor(level);
	const text = percent === null && window > 0 ? formatNumber(window) : formatContextUsage(percent, window, tokens);
	const spans: TspSpan[] = [span(text, color)];
	const pieces: LookPiece[] = [{ icon: "context" }, { t: text, s: color }];
	if (facts.autoCompact) {
		const speculation = facts.speculation ?? "idle";
		const lit = speculation !== "idle";
		pieces.push({ icon: "auto", s: lit ? lookAccent(input, "accent") : color, space: "before", bare: true });
		const auto: TspSpan = { t: \` \${glyph(input, "icon.auto")}\`, s: lit ? nativeAccent(input, "accent") : color };
		spans.push(speculation === "running" ? { ...auto, fx: "pulse" } : auto);
	}
	return view(input, spans, pieces, "context", contextTone(level));
}`;

test("context color sequence follows 15/21/41 percent thresholds", () => {
  const upstream = `/** How full the context window reads. */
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
}`;
  const previous = `/** How full the context window reads. */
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
}`;
  const patched = patch.patchStatusFormat(upstream);
  assert.equal(patch.patchStatusFormat(previous), patched);
  assert.equal(patch.patchStatusFormat(patched), patched);
  assert.match(patched, /if \(percent > 41\) return "error";/);
  assert.match(patched, /if \(percent >= 21\) return "warning";/);
  assert.match(patched, /if \(percent >= 15\) return "purple";/);
  assert.match(patched, /case "purple":\n\t\t\treturn "thinkingHigh";/);
});

test("path lastSegment, compact vim, via and plain context patch idempotently", () => {
  const once = patch.patchStatusSegments(segmentsSource);
  assert.match(once, /import \* as path from "node:path";/);
  assert.match(once, /path\.basename\(facts\.cwd\) \|\| facts\.cwd/);
  assert.match(once, /base === "urban-prime-mono" \? "upm"/);
  assert.match(once, /base === "qutebrowser" \? "qt"/);
  assert.match(
    once,
    /const labels = \{ insert: "I", normal: "N", visual: "V", "visual-line": "VL", replace: "R" \};/,
  );
  assert.match(once, /\{ t: "via ", s: "text" \}/);
  assert.match(once, /\[span\("via ", "text"\), span\(name, native\)\]/);
  assert.match(
    once,
    /return view\(input, \[span\(text, color\)\], \[\{ t: text, s: color \}\]/,
  );
  assert.doesNotMatch(once, /icon: "context"|icon: "auto"|autoCompact/);
  assert.equal(patch.patchStatusSegments(once), once);
});

test("19.3 rewritten model pieces still get the via prefix", () => {
  const start = segmentsSource.indexOf("function modelSeg");
  const end = segmentsSource.indexOf("function contextSeg");
  const source =
    segmentsSource.slice(0, start) +
    `function modelSeg(input: SegInput): SegView {
	const pieces: LookPiece[] = [];
	if (thinking.length > 0 && compact) {
		const resolved = facts.autoThinking ? facts.autoResolvedLevel : undefined;
		pieces.push({ ...thinking[0], lead: true, space: resolved ? "none" : "after" });
	} else pieces.push({ icon: "model", s: look });
	pieces.push({ t: name, s: look });
	const spans: TspSpan[] = [span(name, native)];
	return { spans, look: { pieces } };
}
` +
    segmentsSource.slice(end);
  const once = patch.patchStatusSegments(source);
  assert.match(
    once,
    /const pieces: LookPiece\[\] = \[\{ t: "via ", s: "text" \}\];/,
  );
  assert.match(
    once,
    /const spans: TspSpan\[\] = \[span\("via ", "text"\), span\(name, native\)\];/,
  );
  assert.equal(patch.patchStatusSegments(once), once);
});

test("lastSegment type option patches idempotently", () => {
  const source =
    "\tpath?: { abbreviate?: boolean; maxLength?: number; stripWorkPrefix?: boolean };";
  const once = patch.patchStatusLineTypes(source);
  assert.match(once, /lastSegment\?: boolean/);
  assert.equal(patch.patchStatusLineTypes(once), once);
});

test("19.4.11 truncate path option keeps both fields", () => {
  const source =
    '\tpath?: { abbreviate?: boolean; maxLength?: number; stripWorkPrefix?: boolean; truncate?: "start" | "end" };';
  const once = patch.patchStatusLineTypes(source);
  assert.match(once, /truncate\?: "start" \| "end"; lastSegment\?: boolean/);
  assert.equal(patch.patchStatusLineTypes(once), once);
});

test("narrow status hides only via and the branch icon", () => {
  const source =
    "\tconst row = new LookPainter(cx, look.title).row(look, cx.width);";
  const patched = patch.patchStatusNarrowLabels(source);
  assert.equal(patch.patchStatusNarrowLabels(patched), patched);
  const expression = patched.slice(
    patched.indexOf("const narrow"),
    patched.indexOf("\n\tconst row"),
  );
  const select = new Function(
    "cx",
    "look",
    "node",
    `${expression}; return pieces;`,
  );
  const model = [{ t: "via " }, { t: "Terra" }];
  const git = [{ icon: "branch" }, { t: "main" }];
  assert.deepEqual(
    select({ width: 40 }, { pieces: model }, { key: () => "model" }),
    [{ t: "Terra" }],
  );
  assert.deepEqual(
    select({ width: 40 }, { pieces: git }, { key: () => "git" }),
    [{ t: "main" }],
  );
  assert.deepEqual(
    select({ width: 120 }, { pieces: model }, { key: () => "model" }),
    model,
  );
  assert.deepEqual(
    select({ width: 120 }, { pieces: git }, { key: () => "git" }),
    git,
  );
});

const topSource = `function paintTop(node: UiNode, cx: PaintContext): Block {
	const { theme, width } = cx;
	const chip = look.attachment === "top-rule-chip";
	const band = look.attachment === "top-band";
	const sep: Separator = chip ? { left: "·", right: "·" } : separatorOf(look.separator, theme);
	const bg = look.transparent ? BG_DEFAULT : bgSgr(theme, "statusLineBg");
	const caps = sep.caps && !look.transparent ? sep.caps : undefined;
	const bandCap = band && caps ? theme.symbols.symbol("sep.powerlineCapLeft") : "";

	let segs = look.segs;
	if (band) segs = segs.filter(seg => seg.key() !== "session_name");
	const { percent, window } = look.context;
	const fit = fitStatus(cx, segs, {
		separatorWidth: visibleWidth(sep.left),
	});
	const group = (texts, separator) => texts.length === 0 ? "" : \`\${bg}\${fg} \${texts.join(\` \${sepSgr}\${separator}\${fg} \`)} \${RESET}\`;
	if (width === 0 || (chip && (!leftRow || !rightRow))) row = leftRow + (leftRow && rightRow ? " " : "") + rightRow;
	else row = leftRow + gauge(look, Math.max(1, width - fit.leftWidth - fit.rightWidth), embedded, cx) + rightRow;
}`;

test("band keeps session, draws no caps, and leaves a plain gap", () => {
  const once = patch.patchStatusTop(topSource);
  assert.match(once, /const bg = look\.transparent \|\| band/);
  assert.match(once, /!look\.transparent && !band/);
  assert.match(once, /let segs = look\.segs; \/\/ Keep the session title/);
  assert.doesNotMatch(once, /session_name/);
  assert.match(
    once,
    /" "\.repeat\(Math\.max\(1, width - visibleWidth\(leftRow\) - visibleWidth\(rightRow\)\)\)/,
  );
  assert.match(once, /band \? `\$\{bg\}\$\{fg\}\$\{texts\.join/);
  assert.match(once, /groupPadding: band \? 0 : 2/);
  assert.equal(patch.patchStatusTop(once), once);
});

test("status fit preserves compact band and context priority", () => {
  const source = `function groupWidth(slots: readonly FittedSeg[], sepWidth: number): number {
  let width = 2 + (slots.length - 1) * (sepWidth + 2);
}
interface StatusFitOptions {
	readonly separatorWidth: number;
	/** Groups to keep */
}
const leftWidth = () => groupWidth(left, sepWidth);
const rightWidth = () => groupWidth(right, sepWidth);`;
  const once = patch.patchStatusFit(source);
  assert.match(
    once,
    /padding \+ \(slots\.length - 1\) \* \(sepWidth \+ padding\)/,
  );
  assert.match(once, /groupWidth\(left, sepWidth, options\.groupPadding\)/);
  const formula = once.match(/let width = (.*);/)[1];
  const width = new Function(
    "slots",
    "sepWidth",
    "padding",
    `return ${formula}`,
  );
  assert.equal(width([1, 2, 3, 4, 5, 6], 1, 0), 5);
  assert.equal(width([1, 2, 3, 4, 5, 6], 1, 2), 17);
  assert.equal(patch.patchStatusFit(once), once);
  const priority =
    "priority: elastic ? rightCount + left.length + 2 : rightCount + 1 + (left.length - index),";
  const patched = patch.patchStatusPriorities(priority);
  assert.match(
    patched,
    /id === "context_pct" \? rightCount \+ left\.length \+ 1/,
  );
  const expression = patched.slice("priority: ".length, -1);
  const rank = new Function(
    "elastic",
    "rightCount",
    "left",
    "index",
    "id",
    `return ${expression}`,
  );
  assert.ok(
    rank(false, 1, Array(6), 5, "context_pct") >
      rank(false, 1, Array(6), 1, "git"),
  );
  assert.equal(patch.patchStatusPriorities(patched), patched);
});

const shapesSource = `const band: ComposerShape = {
	id: "band",
	gutter: "╰─ ",
	row: cx => [(cx.gutter ? cx.border(cx.gutter) : "") + cx.text + cx.pad],
};`;

test("band prompt uses the green starship gutter", () => {
  const once = patch.patchComposerShapes(shapesSource);
  assert.match(once, /gutter: " ",/);
  assert.match(once, /cx\.theme\.fg\("success", cx\.gutter\)/);
  assert.equal(patch.patchComposerShapes(once), once);
});

test("quiet welcome startup and session color patch idempotently", () => {
  const startup =
    "if (cfgStartupQuiet.get(settings)) this.#frame.hideWelcome();\n\t\telse this.#frame.showWelcome();";
  const once = patch.patchQuietWelcomeStartup(startup);
  assert.equal(
    once,
    "this.#frame.showWelcome(); // Keep the minimal welcome in quiet mode.",
  );
  assert.equal(patch.patchQuietWelcomeStartup(once), once);
  const color =
    'pieces.push({ t: name, s: lookAccent(input, "accent") });\n\t\t\treturn view(input, [span(name)], pieces, facts.pinned ? "pin" : undefined);';
  const muted = patch.patchSessionNameColor(color);
  assert.match(muted, /span\(name, "muted"\)/);
  assert.equal(patch.patchSessionNameColor(muted), muted);
});

test("working row does not duplicate the status title", () => {
  const source =
    '\t#workingTitleTrailer(): string | undefined {\n\t\tif (cfgComposerShape.get(settings) !== "band") return undefined;';
  const once = patch.patchWorkingTitle(source);
  assert.match(
    once,
    /return undefined; \/\/ The session title lives in the status line only/,
  );
  assert.equal(patch.patchWorkingTitle(once), once);
});
