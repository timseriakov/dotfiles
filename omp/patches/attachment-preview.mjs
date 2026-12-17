/**
 * Restore `images.attachmentPreviewWidth/Height` for OMP 19.2's composer chips.
 *
 * 19.2 moved the attachment band out of @oh-my-pi/pi-tui's `AttachmentChipsBand`
 * (the old interactive-mode chips target) into:
 *   - src/ui/composer/chips.tsx        — builds each card; hardcoded 12ch x 4lines
 *   - src/ui/styles/composer/chips.ts  — paints the cards; hardcoded 12x4 cells
 * Both constants ignored the settings the registry still declares, so the
 * configured 64x20 previews collapsed to 12x4.
 */
export function createAttachmentPreviewPatches({ replaceAny }) {
  function patchComposerChipsPreviewSize(content) {
    let out = replaceAny(
      content,
      [`import type { ChipCardTerm } from "../styles/composer/chips";`],
      `import { attachmentPreviewSize, type ChipCardTerm } from "../styles/composer/chips";`,
      "composer chips import configured preview size",
    ).content;

    out = replaceAny(
      out,
      [
        `function preview(spans: readonly TspSpan[]): TspSpan[] {
\tconst out: TspSpan[] = [];
\tlet lines = PREVIEW_LINES;`,
      ],
      `function preview(spans: readonly TspSpan[], limit = PREVIEW_LINES): TspSpan[] {
\tconst out: TspSpan[] = [];
\tlet lines = limit;`,
      "text chip preview takes configured height",
    ).content;

    out = replaceAny(
      out,
      [
        `function card(atom: PositionedAttachment, attachment?: CardAttachment): JSXNode {
\tconst { data } = atom;`,
        `function card(
\tatom: PositionedAttachment,
\tattachment?: CardAttachment,
\tpaste?: { readonly editable?: () => boolean; readonly replace: (content: string) => void },
): JSXNode {
\tconst { data } = atom;`,
        `function card(atom: PositionedAttachment, attachment?: CardAttachment, popover?: CardPreview): JSXNode {
\tconst { data } = atom;`,
      ],
      `function card(atom: PositionedAttachment, attachment?: CardAttachment, popover?: CardPreview): JSXNode {
\tconst { cols, rows } = attachmentPreviewSize();
\tconst { data } = atom;`,
      "composer chips read configured preview size",
    ).content;

    out = replaceAny(
      out,
      [
        `\t\t\t\t\tspans={preview(spans).map(span => (span.s ? span : { ...span, s: "muted" }))}
\t\t\t\t\twrap="none"
\t\t\t\t\tlines={PREVIEW_LINES}`,
      ],
      `\t\t\t\t\tspans={preview(spans, rows).map(span => (span.s ? span : { ...span, s: "muted" }))}
\t\t\t\t\twrap="none"
\t\t\t\t\tlines={rows}`,
      "text chip preview follows configured height",
    ).content;

    return replaceAny(
      out,
      [`\t\t\t\t\tmax={{ w: "12ch", h: "4lines" }}`],
      `\t\t\t\t\tmax={{ w: \`\${cols}ch\`, h: \`\${rows}lines\` }}`,
      "image chip preview follows configured size",
    ).content;
  }

  // 19.4.3 reserves the chip band height from CHIP_BAND_ROWS; the configured
  // height has to reach that reader or the band paints outside its rows.
  function patchComposerChipBandRows(content) {
    let out = replaceAny(
      content,
      [`import { CHIP_BAND_ROWS } from "../styles/composer/chips";`],
      `import { chipBandRows } from "../styles/composer/chips";`,
      "composer chip band imports configured height",
    ).content;

    return replaceAny(
      out,
      [
        `\treadonly chipsBandRows = computed(() => (this.chips().length > 0 ? CHIP_BAND_ROWS : 0));`,
      ],
      `\tchipsBandRows(): number {
\t\treturn this.chips().length > 0 ? chipBandRows() : 0;
\t}`,
      "composer chip band reserves configured height",
    ).content;
  }

  function patchComposerChipsPreviewStyle(content) {
    let out = replaceAny(
      content,
      [`import { fileLink } from "../tools/file-common";`],
      `import { fileLink } from "../tools/file-common";
import { isSettingsInitialized, settings } from "../../../config/settings";
import {
	cfgImagesAttachmentPreviewHeight,
	cfgImagesAttachmentPreviewWidth,
} from "../../../modes/settings";`,
      "composer chip style imports preview settings",
    ).content;

    out = replaceAny(
      out,
      [
        `const INNER_COLS = 12;
const INNER_ROWS = 4;
/** Rows a chip card band paints: the 12×4 card interior plus its top and bottom borders. */
export const CHIP_BAND_ROWS = INNER_ROWS + 2;
const CARD_GAP = 2;`,
        `const INNER_COLS = 12;
const INNER_ROWS = 4;
/** Rows a chip card band paints: the blank row above it, then the 12×4 card interior and its top and bottom borders. */
export const CHIP_BAND_ROWS = INNER_ROWS + 3;
const CARD_GAP = 2;`,
      ],
      `let INNER_COLS = 12;
let INNER_ROWS = 4;
const CARD_GAP = 2;

/** Apply \`images.attachmentPreviewWidth/Height\` before painting; falls back to 12x4. */
function refreshPreviewSize(): void {
	if (!isSettingsInitialized()) return;
	const clamp = (value: number, fallback: number, min: number, max: number): number =>
		Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;
	INNER_COLS = clamp(cfgImagesAttachmentPreviewWidth.get(settings), 12, 4, 80);
	INNER_ROWS = clamp(cfgImagesAttachmentPreviewHeight.get(settings), 4, 1, 30);
}

/** The card interior in terminal cells, from the configured attachment preview size. */
export function attachmentPreviewSize(): { cols: number; rows: number } {
	refreshPreviewSize();
	return { cols: INNER_COLS, rows: INNER_ROWS };
}

/** Rows the chip band paints: the configured card height plus its borders. */
export function chipBandRows(): number {
	refreshPreviewSize();
	return INNER_ROWS + 3;
}`,
      "composer chip style reads configured preview size",
    ).content;

    out = replaceAny(
      out,
      [
        `function paintCard(node: UiNode, cx: PaintContext): string[] {
	const theme = cx.theme;`,
      ],
      `function paintCard(node: UiNode, cx: PaintContext): string[] {
	refreshPreviewSize();
	const theme = cx.theme;`,
      "painted chip card uses configured size",
    ).content;

    return replaceAny(
      out,
      [
        `function paintChips(node: UiNode, cx: PaintContext): Block {
	const cards = node.children();`,
      ],
      `function paintChips(node: UiNode, cx: PaintContext): Block {
	refreshPreviewSize();
	const cards = node.children();`,
      "painted chip band uses configured size",
    ).content;
  }

  return {
    patchComposerChipsPreviewSize,
    patchComposerChipBandRows,
    patchComposerChipsPreviewStyle,
  };
}
