const DUCK_HELPER = `const DICTATION_AUDIO_DUCK_RATIO = 0.2;

let dictationOriginalOutputVolume: number | null = null;
let dictationAudioDuckQueue: Promise<void> = Promise.resolve();

async function readDictationOutputSettings(): Promise<{ volume: number; muted: boolean } | null> {
	const proc = Bun.spawn(["/usr/bin/osascript", "-e", "get volume settings"], {
		stdout: "pipe",
		stderr: "ignore",
	});
	const [output, exitCode] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
	if (exitCode !== 0) return null;
	const volumeMatch = output.match(/output volume:(\\d+)/);
	const mutedMatch = output.match(/output muted:(true|false)/);
	if (!volumeMatch || !mutedMatch) return null;
	return { volume: Number(volumeMatch[1]), muted: mutedMatch[1] === "true" };
}

async function runDictationVolumeScript(command: string): Promise<void> {
	const proc = Bun.spawn(["/usr/bin/osascript", "-e", command], {
		stdout: "ignore",
		stderr: "ignore",
	});
	await proc.exited;
}

async function applyDictationAudioDuck(duck: boolean): Promise<void> {
	if (duck) {
		if (dictationOriginalOutputVolume !== null) return;
		const settings = await readDictationOutputSettings();
		if (!settings || settings.muted || settings.volume <= 0) return;
		dictationOriginalOutputVolume = settings.volume;
		const target = Math.min(100, Math.max(0, Math.round(settings.volume * DICTATION_AUDIO_DUCK_RATIO)));
		await runDictationVolumeScript(\`set volume output volume \${target}\`);
		return;
	}
	if (dictationOriginalOutputVolume === null) return;
	const originalVolume = dictationOriginalOutputVolume;
	dictationOriginalOutputVolume = null;
	await runDictationVolumeScript(\`set volume output volume \${originalVolume}\`);
}

function setDictationAudioDuck(duck: boolean): Promise<void> {
	if (process.platform !== "darwin") return Promise.resolve();
	dictationAudioDuckQueue = dictationAudioDuckQueue
		.then(() => applyDictationAudioDuck(duck))
		.catch((error) => {
			logger.debug("stt: system audio duck failed", { error });
		});
	return dictationAudioDuckQueue;
}

if (process.platform === "darwin") {
	process.once("exit", () => {
		const originalVolume = dictationOriginalOutputVolume;
		if (originalVolume === null) return;
		dictationOriginalOutputVolume = null;
		try {
			Bun.spawnSync(["/usr/bin/osascript", "-e", \`set volume output volume \${originalVolume}\`], {
				stdout: "ignore",
				stderr: "ignore",
			});
		} catch {
			// best effort restore on exit
		}
	});
}`;

export function patchSttAudioDuck(content, { replaceAny }) {
  const stateAnchor = `export type SttState = "idle" | "recording" | "transcribing";`;
  let patched = replaceAny(
    content,
    [stateAnchor],
    `${stateAnchor}\n\n${DUCK_HELPER}`,
    "inject macOS system audio ducking helper after SttState",
  ).content;

  const setStateAnchor = `\t#setState(state: SttState, options: SttCallbacks): void {\n\t\tthis.#state = state;\n\t\toptions.onStateChange(state);\n\t}\n`;
  const setStatePatched = `\t#setState(state: SttState, options: SttCallbacks): void {\n\t\tthis.#state = state;\n\t\tvoid setDictationAudioDuck(state === "recording");\n\t\toptions.onStateChange(state);\n\t}\n`;
  patched = replaceAny(
    patched,
    [setStateAnchor],
    setStatePatched,
    "call setDictationAudioDuck from #setState",
  ).content;

  const disposeAnchor = `\tdispose(): void {\n\t\tthis.#disposed = true;\n`;
  const disposePatched = `\tdispose(): void {\n\t\tthis.#disposed = true;\n\t\tvoid setDictationAudioDuck(false);\n`;
  patched = replaceAny(
    patched,
    [disposeAnchor],
    disposePatched,
    "restore system audio from dispose",
  ).content;

  return patched;
}
