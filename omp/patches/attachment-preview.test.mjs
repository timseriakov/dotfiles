import assert from "node:assert/strict";
import { test } from "node:test";
import { createAttachmentPreviewPatches } from "./attachment-preview.mjs";

function replaceAny(content, alternatives, newText, label) {
  if (content.includes(newText)) return { content };
  for (const oldText of alternatives) {
    const count = content.split(oldText).length - 1;
    if (count === 1)
      return { content: content.replace(oldText, () => newText) };
  }
  throw new Error(`Patch '${label}' did not match`);
}

const patches = createAttachmentPreviewPatches({ replaceAny });

const chipsSource = String.raw`import { For, type JSXNode } from "@oh-my-pi/pi-tui";
import type { ChipCardTerm } from "../styles/composer/chips";

/** Lines of a text chip's preview. */
const PREVIEW_LINES = 4;

function preview(spans: readonly TspSpan[]): TspSpan[] {
	const out: TspSpan[] = [];
	let lines = PREVIEW_LINES;
	return out;
}

function card(atom: PositionedAttachment, attachment?: CardAttachment): JSXNode {
	const { data } = atom;
	return (
		<card>
			{data.type === "paste" ? (
				<text
					spans={preview(spans).map(span => (span.s ? span : { ...span, s: "muted" }))}
					wrap="none"
					lines={PREVIEW_LINES}
				/>
			) : data.image ? (
				<image
					max={{ w: "12ch", h: "4lines" }}
				/>
			) : null}
		</card>
	);
}
`;

const stylesSource = `import { fileLink } from "../tools/file-common";

const INNER_COLS = 12;
const INNER_ROWS = 4;
/** Rows a chip card band paints: the blank row above it, then the 12×4 card interior and its top and bottom borders. */
export const CHIP_BAND_ROWS = INNER_ROWS + 3;
const CARD_GAP = 2;

function paintCard(node: UiNode, cx: PaintContext): string[] {
	const theme = cx.theme;
	return [];
}

function paintChips(node: UiNode, cx: PaintContext): Block {
	const cards = node.children();
	return { rows: [] };
}
`;

const composerSource = String.raw`import { CHIP_BAND_ROWS } from "../styles/composer/chips";

class Composer {
	readonly chipsBandRows = computed(() => (this.chips().length > 0 ? CHIP_BAND_ROWS : 0));
}
`;

test("composer chips read images.attachmentPreviewWidth/Height", () => {
  const patched = patches.patchComposerChipsPreviewSize(chipsSource);

  assert.match(
    patched,
    /import \{ attachmentPreviewSize, type ChipCardTerm \}/,
  );
  assert.match(patched, /const \{ cols, rows \} = attachmentPreviewSize\(\);/);
  assert.ok(
    patched.includes("max={{ w: `${cols}ch`, h: `${rows}lines` }}"),
    "image max follows the configured card size",
  );
  assert.match(patched, /preview\(spans, rows\)/);
  assert.match(patched, /lines=\{rows\}/);
  assert.equal(patches.patchComposerChipsPreviewSize(patched), patched);
});

test("composer chips patch follows the Tern popover card signature", () => {
  const source = chipsSource.replace(
    "function card(atom: PositionedAttachment, attachment?: CardAttachment): JSXNode {",
    "function card(atom: PositionedAttachment, attachment?: CardAttachment, popover?: CardPreview): JSXNode {",
  );
  const patched = patches.patchComposerChipsPreviewSize(source);
  assert.match(
    patched,
    /function card\(atom: PositionedAttachment, attachment\?: CardAttachment, popover\?: CardPreview\): JSXNode \{\n\tconst \{ cols, rows \} = attachmentPreviewSize\(\);/,
  );
  assert.equal(patches.patchComposerChipsPreviewSize(patched), patched);
});

test("composer chip band reserves the configured height", () => {
  const patched = patches.patchComposerChipBandRows(composerSource);

  assert.match(patched, /import \{ chipBandRows \}/);
  assert.match(patched, /chipsBandRows\(\): number \{/);
  assert.match(
    patched,
    /return this\.chips\(\)\.length > 0 \? chipBandRows\(\) : 0;/,
  );
  assert.equal(patches.patchComposerChipBandRows(patched), patched);
});

test("chip painter uses the configured card size and falls back when settings are unavailable", () => {
  const patched = patches.patchComposerChipsPreviewStyle(stylesSource);

  assert.match(patched, /import \{ isSettingsInitialized, settings \}/);
  assert.match(patched, /let INNER_COLS = 12;/);
  assert.match(patched, /let INNER_ROWS = 4;/);
  assert.doesNotMatch(patched, /export const CHIP_BAND_ROWS/);
  assert.match(patched, /cfgImagesAttachmentPreviewWidth\.get\(settings\)/);
  assert.match(patched, /cfgImagesAttachmentPreviewHeight\.get\(settings\)/);
  assert.match(patched, /if \(!isSettingsInitialized\(\)\) return;/);
  assert.match(patched, /export function attachmentPreviewSize\(\)/);
  assert.match(patched, /export function chipBandRows\(\)/);
  assert.match(patched, /return INNER_ROWS \+ 3;/);
  assert.match(
    patched,
    /function paintCard[\s\S]*?\n\trefreshPreviewSize\(\);/,
  );
  assert.match(
    patched,
    /function paintChips[\s\S]*?\n\trefreshPreviewSize\(\);/,
  );
  assert.equal(patches.patchComposerChipsPreviewStyle(patched), patched);
});
