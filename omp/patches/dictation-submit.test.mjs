import assert from "node:assert/strict";
import { test } from "node:test";
import { createDictationSubmitPatches } from "./dictation-submit.mjs";

function replaceOnce(content, oldText, newText, label) {
  if (content.includes(newText))
    return { content, changed: false, already: true };
  const count = content.split(oldText).length - 1;
  assert.equal(count, 1, `Patch '${label}' expected one anchor`);
  return {
    content: content.replace(oldText, () => newText),
    changed: true,
    already: false,
  };
}

const patches = createDictationSubmitPatches({ replaceOnce });

const composerSource = `class Composer {
\t/**
\t * Receives each submission (after atoms are expanded and the submit transform ran); replaces
\t * the \`onSubmit\` option. The app's input loop sets it.
\t */
\tonSubmit: ((text: string, richText: readonly RichTextPart[]) => void) | undefined;
\t#onKey(key: KeyEvent): boolean {
\t\tif (key.kind === "release") return false;
\t\tif (this.#options.dictating?.() && getKeybindings().matches(key, "tui.input.submit")) return true;
\t\treturn false;
\t}
}`;

const interactiveSource = `class InteractiveMode {
\t#dictationStarting = false;
\t#micCursor: MicCursor | undefined;
\tconstructor() {
\t\tthis.composer.setPredictions({
\t\t\tchoices: () => this.#eventController.composerPrediction.choices,
\t\t\tshown: () => this.#eventController.composerPrediction.shown(),
\t\t\taccepted: rank => this.#eventController.composerPrediction.accepted(rank),
\t\t});
\t}
\tasync handleSTTToggle(): Promise<void> {
\t\tawait this.#readySTTController()?.toggle(this.composer, this.#dictationCallbacks(this.composer));
\t}
\t#dictationCallbacks(target: DictationTarget): SttCallbacks {
\t\treturn {
\t\t\tonStateChange: (state: SttState) => {
\t\t\t\tif (state === "recording") {
\t\t\t\t\tthis.#micCursor?.dispose();
\t\t\t\t\tthis.#micCursor = new MicCursor(target);
\t\t\t\t} else if (state === "transcribing") {
\t\t\t\t\tthis.#micCursor?.showTranscribing();
\t\t\t\t} else {
\t\t\t\t\tthis.#micCursor?.dispose();
\t\t\t\t\tthis.#micCursor = undefined;
\t\t\t\t}
\t\t\t},
\t\t};
\t}
}`;

test("composer Enter delegates to dictation submit instead of swallowing silently", () => {
  const once = patches.patchComposerDictationSubmit(composerSource);
  assert.match(once, /onDictationSubmit: \(\(\) => void\) \| undefined;/);
  assert.match(
    once,
    /tui\.input\.submit"\)\) \{\n\t\t\tthis\.onDictationSubmit\?\.\(\);\n\t\t\treturn true;/,
  );
  assert.doesNotMatch(once, /tui\.input\.submit"\)\) return true;/);
  assert.equal(patches.patchComposerDictationSubmit(once), once);
});

test("interactive mode stops dictation, waits for idle, then submits non-empty draft", () => {
  const once = patches.patchInteractiveModeDictationSubmit(interactiveSource);
  assert.match(once, /#submitAfterDictation = false;/);
  assert.match(
    once,
    /this\.composer\.onDictationSubmit = \(\) => void this\.#submitDictation\(\);/,
  );
  assert.match(
    once,
    /if \(controller\.state === "recording"\) await controller\.stop\(\);/,
  );
  assert.match(
    once,
    /if \(state === "idle" && this\.#submitAfterDictation\) \{\n\t\t\t\t\tthis\.#submitAfterDictation = false;\n\t\t\t\t\tthis\.#submitComposerDraft\(\);/,
  );
  assert.match(
    once,
    /composer\.text\(\)\.trim\(\) \|\| composer\.pendingImages\.length > 0 \|\| composer\.pendingAudios\.length > 0/,
  );
  assert.equal(patches.patchInteractiveModeDictationSubmit(once), once);
});
