import assert from "node:assert/strict";
import { test } from "node:test";
import { createKittyFocusRetransmitPatches } from "./kitty-focus-retransmit.mjs";

function replaceAny(content, alternatives, newText, label) {
  if (content.includes(newText)) return { content };
  for (const oldText of alternatives) {
    if (content.split(oldText).length - 1 === 1)
      return { content: content.replace(oldText, () => newText) };
  }
  throw new Error(`Patch '${label}' did not match`);
}

const patches = createKittyFocusRetransmitPatches({ replaceAny });

const storeSource = `	/**
	 * The terminal display was reset (history and screen cleared): free every
	 * kitty image now; the next sequences transmit the drawn ones again.
	 */
	reset(): void {
		const multiplexer = this.#capabilities().multiplexer;
		for (const entry of this.#entries.values()) {
			if (entry.held.size > 0) this.#free(entry, multiplexer);
		}
	}
`;

const hostSource = `	const termRenderer = (): Renderer => {
		const backend = new TermBackend({});
		haltRenderer = () => {
			debug?.stop();
			backend.stop();
		};
		backend.start();
		return {
			setMouse(tracking) {
				mouse = tracking;
				driver.setMouse(tracking, options.screen?.() === "fullscreen");
				if (tracking === "off") backend.clearHover();
			},
			async suspend(run) {
				finally {
					const fullscreen = options.screen?.() === "fullscreen";
					if (fullscreen) driver.setMouse(mouse, true);
					if (!fullscreen || backend.wroteHistory) driver.resetDisplay();
					backend.start();
				}
			},
			stop() {
				// Graceful shutdown: the whole transcript goes into terminal history before the terminal is handed back.
				try {
					backend.flush();
				} finally {
					backend.stop();
				}
			},
		};
	};
`;

test("image store gains an invalidate method that leaves grid/history alone", () => {
  const patched = patches.patchTerminalImagesInvalidate(storeSource);
  assert.match(patched, /invalidate\(screen\?: Screen\): void \{/);
  assert.match(patched, /entry\.held\.delete\(target\);/);
  assert.match(patched, /entry\.virtual\[target\]\.clear\(\);/);
  assert.doesNotMatch(patched, /kittyDeleteAll/);
  assert.equal(patches.patchTerminalImagesInvalidate(patched), patched);
});

test("host resends held images on focus-in and requests focus reporting inside tmux", () => {
  const patched = patches.patchHostFocusRetransmit(hostSource);
  assert.match(patched, /event\.type !== "focus" \|\| !event\.focused/);
  assert.match(patched, /driver\.images\.invalidate\(\);/);
  assert.match(patched, /backend\.requestRender\(\);/);
  assert.match(patched, /driver\.identity\.multiplexer !== null/);
  assert.match(patched, /unwatchFocus\(\);/);
  assert.match(
    patched,
    /if \(fullscreen \|\| driver\.identity\.multiplexer !== null\) driver\.setMouse/,
  );
  assert.equal(patches.patchHostFocusRetransmit(patched), patched);
});

test("missing upstream anchors fail loudly", () => {
  assert.throws(
    () => patches.patchTerminalImagesInvalidate("reset() {}"),
    /did not match/,
  );
  assert.throws(() => patches.patchHostFocusRetransmit(""), /did not match/);
});
