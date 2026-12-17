/**
 * Enter while speech-to-text is recording/transcribing: finish dictation and
 * submit the draft once the final transcript lands.
 */
export function createDictationSubmitPatches(ctx) {
  const { replaceOnce } = ctx;

  function patchComposerDictationSubmit(content) {
    let out = content;

    out = replaceOnce(
      out,
      `\t/**
\t * Receives each submission (after atoms are expanded and the submit transform ran); replaces
\t * the \`onSubmit\` option. The app's input loop sets it.
\t */
\tonSubmit: ((text: string, richText: readonly RichTextPart[]) => void) | undefined;
`,
      `\t/**
\t * Receives each submission (after atoms are expanded and the submit transform ran); replaces
\t * the \`onSubmit\` option. The app's input loop sets it.
\t */
\tonSubmit: ((text: string, richText: readonly RichTextPart[]) => void) | undefined;
\t/** Called when Enter asks dictation to finish and send once the transcript lands. */
\tonDictationSubmit: (() => void) | undefined;
`,
      "composer dictation submit hook",
    ).content;

    out = replaceOnce(
      out,
      `\t\tif (this.#options.dictating?.() && getKeybindings().matches(key, "tui.input.submit")) return true;`,
      `\t\tif (this.#options.dictating?.() && getKeybindings().matches(key, "tui.input.submit")) {
\t\t\tthis.onDictationSubmit?.();
\t\t\treturn true;
\t\t}`,
      "composer Enter finishes dictation and sends",
    ).content;

    return out;
  }

  function patchInteractiveModeDictationSubmit(content) {
    let out = content;

    out = replaceOnce(
      out,
      `\t#dictationStarting = false;
\t#micCursor: MicCursor | undefined;
`,
      `\t#dictationStarting = false;
\t/** Enter while dictating: send after the capture stops and its transcript lands. */
\t#submitAfterDictation = false;
\t#micCursor: MicCursor | undefined;
`,
      "interactive dictation submit state",
    ).content;

    out = replaceOnce(
      out,
      `\t\tthis.composer.setPredictions({
\t\t\tchoices: () => this.#eventController.composerPrediction.choices,
\t\t\tshown: () => this.#eventController.composerPrediction.shown(),
\t\t\taccepted: rank => this.#eventController.composerPrediction.accepted(rank),
\t\t});
`,
      `\t\tthis.composer.setPredictions({
\t\t\tchoices: () => this.#eventController.composerPrediction.choices,
\t\t\tshown: () => this.#eventController.composerPrediction.shown(),
\t\t\taccepted: rank => this.#eventController.composerPrediction.accepted(rank),
\t\t});
\t\tthis.composer.onDictationSubmit = () => void this.#submitDictation();
`,
      "interactive wires dictation submit",
    ).content;

    out = replaceOnce(
      out,
      `\tasync handleSTTToggle(): Promise<void> {
\t\tawait this.#readySTTController()?.toggle(this.composer, this.#dictationCallbacks(this.composer));
\t}
`,
      `\tasync handleSTTToggle(): Promise<void> {
\t\tawait this.#readySTTController()?.toggle(this.composer, this.#dictationCallbacks(this.composer));
\t}

\t/** Enter while dictating: stop the capture, wait for the transcript, then send the draft. */
\tasync #submitDictation(): Promise<void> {
\t\tconst controller = this.#sttController;
\t\tif (!controller || controller.state === "idle") {
\t\t\tthis.#submitComposerDraft();
\t\t\treturn;
\t\t}
\t\tthis.#submitAfterDictation = true;
\t\tif (controller.state === "recording") await controller.stop();
\t}

\t#submitComposerDraft(): void {
\t\tconst composer = this.composer;
\t\tif (composer.text().trim() || composer.pendingImages.length > 0 || composer.pendingAudios.length > 0) {
\t\t\tcomposer.submit();
\t\t}
\t}
`,
      "interactive dictation submit helpers",
    ).content;

    out = replaceOnce(
      out,
      `\t\t\t\t} else {
\t\t\t\t\tthis.#micCursor?.dispose();
\t\t\t\t\tthis.#micCursor = undefined;
\t\t\t\t}
\t\t\t},
`,
      `\t\t\t\t} else {
\t\t\t\t\tthis.#micCursor?.dispose();
\t\t\t\t\tthis.#micCursor = undefined;
\t\t\t\t}
\t\t\t\tif (state === "idle" && this.#submitAfterDictation) {
\t\t\t\t\tthis.#submitAfterDictation = false;
\t\t\t\t\tthis.#submitComposerDraft();
\t\t\t\t}
\t\t\t},
`,
      "interactive submits draft after dictation settles",
    ).content;

    return out;
  }

  return {
    patchComposerDictationSubmit,
    patchInteractiveModeDictationSubmit,
  };
}
