/**
 * Draw attached images in the terminal's user-message bubble.
 *
 * 19.2's `src/ui/styles/messages/user.ts` paints only the prompt's `md`
 * child; the `omp.user.images` row is native-only. The image nodes already
 * carry a blob, pixel size and the terminal's max box, so pi-tui's
 * `paintImage` can draw them (or their `alt` fallback) without new plumbing.
 *
 * The gallery is stacked above the bubble, one cell in and two cells narrower
 * than the card, sharing the prompt's inset. Multiple images each take their
 * rows; `paintImage` enforces `tui.maxInlineImageColumns/Rows`, the viewport
 * cap and the terminal's image budget. Badges and OSC 133 zones stay on the
 * bubble rows instead of overwriting an image row.
 */
export function createUserMessageImagePatches({ replaceAny }) {
  const oldPaintUser = `function paintUser(node: UiNode, cx: PaintContext): Block {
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
}`;

  const newPaintUser = `function paintUser(node: UiNode, cx: PaintContext): Block {
	const theme = cx.theme;
	const prompt = node.children().find(child => child.kind === "md");
	const bubble = prompt ? bubbleRows(cx, prompt, cx.width) : [];
	if (cx.height === 1) {
		if (bubble.length > 0) return { rows: [emergencyRow(bubble)] };
		const pictures = attachmentRows(cx, node);
		return pictures.length > 0 ? { rows: [pictures[0]!] } : EMPTY_BLOCK;
	}
	const pictures = attachmentRows(cx, node);
	if (bubble.length === 0 && pictures.length === 0) return EMPTY_BLOCK;
	const rows = [...pictures, ...bubble];
	const top = pictures.length;
	const term = termOf<UserTerm>(node);
	if (term.steered || term.reaction !== undefined) {
		const marker = term.steered ? theme.fg("accent", "*") : "";
		const emoji = term.reaction ?? "";
		const gap = Math.max(0, cx.width - 2 - visibleWidth(marker) - visibleWidth(emoji));
		const badge = fillRow(theme, BG, \` \${marker}\${" ".repeat(gap)}\${emoji}\`, cx.width);
		if (bubble.length > 0) rows[top] = badge;
		else rows.push(badge);
	}
	if (term.zones && bubble.length > 0) {
		rows[top] = ZONE_START + rows[top]!;
		rows[rows.length - 1] += ZONE_CLOSE;
	}
	return { rows };
}`;

  // 19.3.0 moved OSC 133 prompt zones to the block's `historyMark` and
  // renamed emergencyRow() to firstContentRow(), which returns an index.
  const paintUser1930 = `function paintUser(node: UiNode, cx: PaintContext): Block {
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
}`;

  // 19.4.8 draws the image strip natively, under the bubble; only the
  // placement changes here (the gallery moves above the bubble).
  const paintUser1948 = `function paintUser(node: UiNode, cx: PaintContext): Block {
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
}`;

  const newPaintUser1930 = `function paintUser(node: UiNode, cx: PaintContext): Block {
	const theme = cx.theme;
	const prompt = node.children().find(child => child.kind === "md");
	const bubble = prompt ? bubbleRows(cx, prompt, cx.width) : [];
	if (cx.height === 1) {
		if (bubble.length > 0) return { rows: [bubble[firstContentRow(bubble)]!] };
		const pictures = attachmentRows(cx, node);
		return pictures.length > 0 ? { rows: [pictures[0]!] } : EMPTY_BLOCK;
	}
	const pictures = attachmentRows(cx, node);
	if (bubble.length === 0 && pictures.length === 0) return EMPTY_BLOCK;
	const rows = [...pictures, ...bubble];
	const top = pictures.length;
	const term = termOf<UserTerm>(node);
	if (term.steered || term.reaction !== undefined) {
		const marker = term.steered ? theme.fg("accent", "*") : "";
		const emoji = term.reaction ?? "";
		const gap = Math.max(0, cx.width - 2 - visibleWidth(marker) - visibleWidth(emoji));
		const badge = fillRow(theme, BG, \` \${marker}\${" ".repeat(gap)}\${emoji}\`, cx.width);
		if (bubble.length > 0) rows[top] = badge;
		else rows.push(badge);
	}
	if (term.zones && bubble.length > 0) {
		return {
			rows,
			historyMark: {
				key: term.zoneKey ?? node,
				row: top + firstContentRow(bubble),
				before: ZONE_START,
				after: ZONE_CLOSE,
			},
		};
	}
	return { rows };
}`;

  function patchUserMessageImages(content) {
    let out = replaceAny(
      content,
      [
        `import { type Block, defineRolePainter, EMPTY_BLOCK, type PaintContext } from "@oh-my-pi/pi-tui/term/paint";`,
      ],
      `import { type Block, defineRolePainter, EMPTY_BLOCK, type PaintContext, roleOf } from "@oh-my-pi/pi-tui/term/paint";`,
      "user message image role lookup",
    ).content;

    out = replaceAny(
      out,
      [`import { styledText } from "@oh-my-pi/pi-tui/term/painters/layout";`],
      `import { paintImage } from "@oh-my-pi/pi-tui/term/painters/image";
import { styledText } from "@oh-my-pi/pi-tui/term/painters/layout";`,
      "user message image painter",
    ).content;

    out = replaceAny(
      out,
      [`import { fileLink } from "../tools/file-common";`],
      `import { fileLink, imageLink } from "../tools/file-common";`,
      "user message image fallback link",
    ).content;

    out = replaceAny(
      out,
      [
        ` * - Tools and thumbnails are native-only.`,
        ` * - Tools are native-only. Attached images draw under the bubble, after the
 *   row the prompt mark is on, where the terminal draws images.`,
      ],
      ` * - Tools are native-only. Attached images draw above the bubble, one
 *   cell in and two cells narrower than the card; \`[Image #n]\` where the
 *   terminal draws no pictures.`,
      "user message image doc",
    ).content;

    out = replaceAny(
      out,
      [` * - An empty prompt draws nothing.`],
      ` * - An empty prompt draws nothing unless it has attached images.`,
      "user message image-only doc",
    ).content;

    out = replaceAny(
      out,
      [`function paintUser(node: UiNode, cx: PaintContext): Block {`],
      `/**
 * The attached images above the prompt: each \`image\` of the
 * \`omp.user.images\` row drawn one cell in, at most two cells narrower than
 * the card, with its \`[Image #n]\` label where the terminal cannot draw it.
 * They stack vertically: a drawn picture owns its rows on every protocol but
 * kitty's placeholder cells.
 */
function attachmentRows(cx: PaintContext, node: UiNode): string[] {
	const gallery = node.children().find(child => roleOf(child) === "omp.user.images");
	if (!gallery) return [];
	const inset = cx.width > 2 ? 1 : 0;
	const inner = Object.create(cx, {
		width: { value: Math.max(1, cx.width - inset * 2), enumerable: true },
	}) as PaintContext;
	const pad = " ".repeat(inset);
	const rows: string[] = [];
	for (const image of gallery.children()) {
		if (image.kind !== "image") continue;
		const alt = propsOf<{ alt?: string }>(image).alt ?? "image";
		const label = imageLink(cx, cx.theme.fg("muted", \`[Image \${alt}]\`), propsOf<{ blob?: string }>(image).blob);
		rows.push(...paintImage(image, inner, label).rows.map(row => \`\${pad}\${row}\`));
	}
	return rows;
}

function paintUser(node: UiNode, cx: PaintContext): Block {`,
      "user message attachment rows",
    ).content;

    if (out.includes(paintUser1948)) {
      return replaceAny(
        out,
        [paintUser1948],
        newPaintUser1930,
        "user message paints attachments",
      ).content;
    }
    if (out.includes(newPaintUser1930)) return out;
    if (out.includes(paintUser1930)) {
      return replaceAny(
        out,
        [paintUser1930],
        newPaintUser1930,
        "user message paints attachments",
      ).content;
    }
    return replaceAny(
      out,
      [oldPaintUser],
      newPaintUser,
      "user message paints attachments",
    ).content;
  }

  return { patchUserMessageImages };
}
