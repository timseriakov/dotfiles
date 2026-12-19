import assert from "node:assert/strict";
import { test } from "node:test";
import { patchSttAudioDuck } from "./stt-audio-duck.mjs";

function replaceAny(content, alternatives, newText, label) {
  if (content.includes(newText)) {
    return { content, changed: false, already: true };
  }
  for (const oldText of alternatives) {
    const count = content.split(oldText).length - 1;
    if (count === 1) {
      return {
        content: content.replace(oldText, () => newText),
        changed: true,
        already: false,
      };
    }
  }
  const counts = alternatives
    .map((oldText) => content.split(oldText).length - 1)
    .join(", ");
  throw new Error(
    `Patch '${label}' expected one of ${alternatives.length} alternatives, counts [${counts}]. Upstream source changed.`,
  );
}

const source = `import { logger } from "@oh-my-pi/pi-utils";

export type SttState = "idle" | "recording" | "transcribing";

export class SttController {
\t#state: SttState = "idle";
\t#disposed = false;

\t#setState(state: SttState, options: SttCallbacks): void {
\t\tthis.#state = state;
\t\toptions.onStateChange(state);
\t}

\tdispose(): void {
\t\tthis.#disposed = true;
\t\tthis.#startAbort?.abort();
\t}
}
`;

test("injects the macOS system audio ducking helper after SttState", () => {
  const patched = patchSttAudioDuck(source, { replaceAny });
  const anchor =
    'export type SttState = "idle" | "recording" | "transcribing";';
  assert.ok(patched.includes(`${anchor}\n\n`));
  assert.ok(
    patched.indexOf("function setDictationAudioDuck") > patched.indexOf(anchor),
  );
  assert.ok(
    patched.indexOf("function setDictationAudioDuck") <
      patched.indexOf("export class"),
  );
  assert.match(patched, /process\.platform !== "darwin"/);
  assert.match(
    patched,
    /import \{ dlopen as dictationFFIDlopen, FFIType as DictationFFIType, ptr as dictationFFIPtr \} from "bun:ffi";/,
  );
  assert.match(patched, /CoreAudio\.framework\/CoreAudio/);
  assert.match(patched, /AudioObjectGetPropertyData:/);
  assert.match(patched, /AudioObjectSetPropertyData:/);
  assert.match(patched, /AudioObjectHasProperty:/);
  assert.match(patched, /DICTATION_AUDIO_DUCK_RATIO = 0\.2/);
  assert.match(patched, /DICTATION_AUDIO_DUCK_FADE_MS = 125/);
  assert.match(patched, /DICTATION_AUDIO_RESTORE_FADE_MS = 1000/);
  assert.match(patched, /progress \* progress \* \(3 - 2 \* progress\)/);
  assert.match(
    patched,
    /logger\.debug\("stt: system audio duck failed", \{ error \}\)/,
  );
  assert.match(patched, /process\.once\("exit"/);
  assert.match(patched, /getDictationCoreAudio\(\)\?\.write\(originalVolume\)/);
  assert.ok(!patched.includes("osascript"));
});

test("ducks while recording and restores on transcribing and idle", () => {
  const patched = patchSttAudioDuck(source, { replaceAny });
  const setState = patched.slice(
    patched.indexOf("#setState("),
    patched.indexOf("dispose(): void {"),
  );
  assert.match(
    setState,
    /this\.#state = state;\n\t\tvoid setDictationAudioDuck\(state === "recording"\);\n\t\toptions\.onStateChange\(state\);/,
  );
});

test("restores system audio in dispose", () => {
  const patched = patchSttAudioDuck(source, { replaceAny });
  const dispose = patched.slice(patched.indexOf("dispose(): void {"));
  assert.match(
    dispose,
    /this\.#disposed = true;\n\t\tvoid setDictationAudioDuck\(false\);/,
  );
});

test("is idempotent when applied twice", () => {
  const once = patchSttAudioDuck(source, { replaceAny });
  assert.equal(patchSttAudioDuck(once, { replaceAny }), once);
});
