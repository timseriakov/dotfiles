import assert from "node:assert/strict";
import { test } from "node:test";
import { createUserMessageImagePatches } from "./user-message-images.mjs";

function replaceAny(content, alternatives, newText, label) {
  if (content.includes(newText)) return { content };
  for (const oldText of alternatives) {
    const count = content.split(oldText).length - 1;
    if (count === 1)
      return { content: content.replace(oldText, () => newText) };
  }
  throw new Error(`Patch '${label}' did not match`);
}

const patch = createUserMessageImagePatches({ replaceAny });

const source = `/**
 * \`omp.user\` cards: the user's prompt as a filled bubble.
 *
 * - The live-steering marker (\`*\`, accent) and the reaction emoji take the
 *   top fill row (left and right, inside the padding).
 * - Tools and thumbnails are native-only.
 * - A one-row allocation shows the first content row (no zone marks).
 * - With prompt zones on, the bubble is an OSC 133 prompt zone.
 * - An empty prompt draws nothing.
 */
import type { UiNode } from "@oh-my-pi/pi-tui";
import { type Block, defineRolePainter, EMPTY_BLOCK, type PaintContext } from "@oh-my-pi/pi-tui/term/paint";
import { styledText } from "@oh-my-pi/pi-tui/term/painters/layout";
import { fileLink } from "../tools/file-common";

function paintUser(node: UiNode, cx: PaintContext): Block {
	const theme = cx.theme;
	const prompt = node.children().find(child => child.kind === "md");
	if (!prompt) return EMPTY_BLOCK;
	const rows = bubbleRows(cx, prompt, cx.width);
	if (rows.length === 0) return EMPTY_BLOCK;
	if (cx.height === 1) return { rows: [emergencyRow(rows)] };
	const term = termOf<UserTerm>(node);
	if (term.steered || term.reaction !== undefined) {
		const marker = term.steered ? theme.fg("accent", "*") : "";
		const emoji = term.reaction ?? "";
		const gap = Math.max(0, cx.width - 2 - visibleWidth(marker) - visibleWidth(emoji));
		rows[0] = fillRow(theme, BG, \` \${marker}\${" ".repeat(gap)}\${emoji}\`, cx.width);
	}
	if (term.zones) {
		rows[0] = ZONE_START + rows[0]!;
		rows[rows.length - 1] += ZONE_CLOSE;
	}
	return { rows };
}
`;

test("user message stacks every attached image above the bubble", () => {
  const patched = patch.patchUserMessageImages(source);

  assert.match(
    patched,
    /import \{ type Block, defineRolePainter, EMPTY_BLOCK, type PaintContext, roleOf \}/,
  );
  assert.match(
    patched,
    /import \{ paintImage \} from "@oh-my-pi\/pi-tui\/term\/painters\/image";/,
  );
  assert.match(
    patched,
    /import \{ fileLink, imageLink \} from "\.\.\/tools\/file-common";/,
  );
  assert.match(
    patched,
    /function attachmentRows\(cx: PaintContext, node: UiNode\): string\[\]/,
  );
  assert.match(patched, /roleOf\(child\) === "omp\.user\.images"/);
  assert.match(patched, /for \(const image of gallery\.children\(\)\)/);
  assert.match(patched, /image\.kind !== "image"/);
  assert.match(
    patched,
    /propsOf<\{ alt\?: string \}>\(image\)\.alt \?\? "image"/,
  );
  assert.ok(
    patched.includes('cx.theme.fg("muted", `[Image ${alt}]`)'),
    "undrawable images fall back to their numbered label",
  );
  assert.match(patched, /imageLink\(cx, cx\.theme\.fg\("muted"/);
  assert.match(patched, /paintImage\(image, inner, label\)/);
  assert.match(patched, /Math\.max\(1, cx\.width - inset \* 2\)/);
  assert.doesNotMatch(patched, /gallery\.children\(\)\.slice/);
  assert.match(patched, /const rows = \[\.\.\.pictures, \.\.\.bubble\];/);
  assert.match(patched, /const top = pictures\.length;/);
  assert.match(patched, /if \(bubble\.length > 0\) rows\[top\] = badge;/);
  assert.match(patched, /if \(term\.zones && bubble\.length > 0\)/);
  assert.match(patched, /rows\[top\] = ZONE_START \+ rows\[top\]!/);
  assert.doesNotMatch(patched, /Tools and thumbnails are native-only/);
  assert.match(
    patched,
    /An empty prompt draws nothing unless it has attached images/,
  );
  assert.equal(patch.patchUserMessageImages(patched), patched);
});

test("image-only prompts and one-row allocations keep their pictures", () => {
  const patched = patch.patchUserMessageImages(source);

  assert.match(
    patched,
    /const bubble = prompt \? bubbleRows\(cx, prompt, cx\.width\) : \[\];/,
  );
  assert.match(patched, /const pictures = attachmentRows\(cx, node\);/);
  assert.match(
    patched,
    /if \(bubble\.length === 0 && pictures\.length === 0\) return EMPTY_BLOCK;/,
  );
  assert.match(
    patched,
    /if \(bubble\.length > 0\) return \{ rows: \[emergencyRow\(bubble\)\] \};/,
  );
  assert.match(
    patched,
    /return pictures\.length > 0 \? \{ rows: \[pictures\[0\]!\] \} : EMPTY_BLOCK;/,
  );
});

test("19.3 historyMark zones move below the image gallery", () => {
  const paint1930 = `function paintUser(node: UiNode, cx: PaintContext): Block {
	const theme = cx.theme;
	const prompt = node.children().find(child => child.kind === "md");
	if (!prompt) return EMPTY_BLOCK;
	const rows = bubbleRows(cx, prompt, cx.width);
	if (rows.length === 0) return EMPTY_BLOCK;
	if (cx.height === 1) return { rows: [rows[firstContentRow(rows)]!] };
	const term = termOf<UserTerm>(node);
	if (term.steered || term.reaction !== undefined) {
		const marker = term.steered ? theme.fg("accent", "*") : "";
		const emoji = term.reaction ?? "";
		const gap = Math.max(0, cx.width - 2 - visibleWidth(marker) - visibleWidth(emoji));
		rows[0] = fillRow(theme, BG, \` \${marker}\${" ".repeat(gap)}\${emoji}\`, cx.width);
	}
	return term.zones
		? {
				rows,
				historyMark: {
					key: term.zoneKey ?? node,
					row: firstContentRow(rows),
					before: ZONE_START,
					after: ZONE_CLOSE,
				},
			}
		: { rows };
}
`;
  const source1930 =
    source.slice(0, source.indexOf("function paintUser")) + paint1930;
  const patched = patch.patchUserMessageImages(source1930);

  assert.match(patched, /row: top \+ firstContentRow\(bubble\),/);
  assert.match(patched, /historyMark: \{/);
  assert.doesNotMatch(patched, /emergencyRow/);
  assert.equal(patch.patchUserMessageImages(patched), patched);
});

test("19.4 native image strip moves above the bubble", () => {
  const paint1948 = `function paintUser(node: UiNode, cx: PaintContext): Block {
	const theme = cx.theme;
	const prompt = node.children().find(child => child.kind === "md");
	if (!prompt) return EMPTY_BLOCK;
	const rows = bubbleRows(cx, prompt, cx.width);
	if (rows.length === 0) return EMPTY_BLOCK;
	if (cx.height === 1) return { rows: [rows[firstContentRow(rows)]!] };
	const term = termOf<UserTerm>(node);
	if (term.steered || term.reaction !== undefined) {
		const marker = term.steered ? theme.fg("accent", "*") : "";
		const emoji = term.reaction ?? "";
		const gap = Math.max(0, cx.width - 2 - visibleWidth(marker) - visibleWidth(emoji));
		rows[0] = fillRow(theme, BG, \` \${marker}\${" ".repeat(gap)}\${emoji}\`, cx.width);
	}
	// Images sit under the bubble, after the prompt mark's row: their rows keep the exact shape the
	// image protocol needs. One under another: a \`row\` sizes children by visible width, and an image
	// row's is all escapes.
	const strip = cx.images && node.children().find(child => roleOf(child) === "omp.user.images");
	for (const image of strip ? strip.children() : []) rows.push("", ...cx.paint(image, cx.width).rows);
	return term.zones
		? {
				rows,
				historyMark: {
					key: term.zoneKey ?? node,
					row: firstContentRow(rows),
					before: ZONE_START,
					after: ZONE_CLOSE,
				},
			}
		: { rows };
}
`;
  const source1948 = `/**
 * \`omp.user\` cards: the user's prompt as a filled bubble.
 *
 * - Tools are native-only. Attached images draw under the bubble, after the
 *   row the prompt mark is on, where the terminal draws images.
 * - An empty prompt draws nothing.
 */
import type { UiNode } from "@oh-my-pi/pi-tui";
import { type Block, defineRolePainter, EMPTY_BLOCK, type PaintContext, roleOf } from "@oh-my-pi/pi-tui/term/paint";
import { styledText } from "@oh-my-pi/pi-tui/term/painters/layout";
import { fileLink } from "../tools/file-common";

${paint1948}`;
  const patched = patch.patchUserMessageImages(source1948);

  assert.match(
    patched,
    /Attached images draw above the bubble, one\n \*   cell in/,
  );
  assert.doesNotMatch(patched, /Images sit under the bubble/);
  assert.doesNotMatch(patched, /const strip = cx\.images/);
  assert.match(
    patched,
    /function attachmentRows\(cx: PaintContext, node: UiNode\)/,
  );
  assert.match(patched, /row: top \+ firstContentRow\(bubble\),/);
  assert.equal(patch.patchUserMessageImages(patched), patched);
});
