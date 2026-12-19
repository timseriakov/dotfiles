const DUCK_HELPER = `import { dlopen as dictationFFIDlopen, FFIType as DictationFFIType, ptr as dictationFFIPtr } from "bun:ffi";

const DICTATION_AUDIO_DUCK_RATIO = 0.2;
const DICTATION_AUDIO_DUCK_FADE_MS = 125;
const DICTATION_AUDIO_RESTORE_FADE_MS = 1000;
const DICTATION_AUDIO_FRAME_MS = 16;

type DictationCoreAudio = {
	read(): { volume: number; muted: boolean } | null;
	write(volume: number): void;
};

let dictationCoreAudio: DictationCoreAudio | null | undefined;
let dictationOriginalOutputVolume: number | null = null;
let dictationDesiredAudioDuck: boolean | null = null;
let dictationFadeGeneration = 0;
let dictationFadePromise: Promise<void> = Promise.resolve();

function dictationFourCC(chars: string): number {
	let value = 0;
	for (let index = 0; index < chars.length; index += 1) {
		value = (value << 8) | chars.charCodeAt(index);
	}
	return value >>> 0;
}

function getDictationCoreAudio(): DictationCoreAudio | null {
	if (dictationCoreAudio !== undefined) return dictationCoreAudio;
	dictationCoreAudio = null;
	if (process.platform !== "darwin") return dictationCoreAudio;
	try {
		const library = dictationFFIDlopen("/System/Library/Frameworks/CoreAudio.framework/CoreAudio", {
			AudioObjectGetPropertyData: {
				args: [
					DictationFFIType.u32,
					DictationFFIType.ptr,
					DictationFFIType.u32,
					DictationFFIType.ptr,
					DictationFFIType.ptr,
					DictationFFIType.ptr,
				],
				returns: DictationFFIType.i32,
			},
			AudioObjectSetPropertyData: {
				args: [
					DictationFFIType.u32,
					DictationFFIType.ptr,
					DictationFFIType.u32,
					DictationFFIType.ptr,
					DictationFFIType.u32,
					DictationFFIType.ptr,
				],
				returns: DictationFFIType.i32,
			},
			AudioObjectHasProperty: {
				args: [DictationFFIType.u32, DictationFFIType.ptr],
				returns: DictationFFIType.u8,
			},
		});
		const symbols = library.symbols;
		const globalScope = dictationFourCC("glob");
		const outputScope = dictationFourCC("outp");
		const defaultOutputSelector = dictationFourCC("dOut");
		const volumeSelector = dictationFourCC("volm");
		const muteSelector = dictationFourCC("mute");
		const makeAddress = (selector: number, scope: number, element: number) => {
			const address = new Uint8Array(12);
			const view = new DataView(address.buffer);
			view.setUint32(0, selector, true);
			view.setUint32(4, scope, true);
			view.setUint32(8, element, true);
			return address;
		};
		const defaultOutputAddress = makeAddress(defaultOutputSelector, globalScope, 0);
		const deviceOutput = new Uint32Array(1);
		const deviceSize = new Uint32Array([4]);
		const deviceStatus = symbols.AudioObjectGetPropertyData(
			1,
			dictationFFIPtr(defaultOutputAddress),
			0,
			null,
			dictationFFIPtr(deviceSize),
			dictationFFIPtr(deviceOutput),
		);
		const deviceId = deviceOutput[0];
		if (deviceStatus !== 0 || deviceId === 0) return dictationCoreAudio;
		const hasProperty = (selector: number, element: number) => {
			const address = makeAddress(selector, outputScope, element);
			return symbols.AudioObjectHasProperty(deviceId, dictationFFIPtr(address)) !== 0;
		};
		const volumeElements = hasProperty(volumeSelector, 0)
			? [0]
			: [1, 2].filter((element) => hasProperty(volumeSelector, element));
		if (volumeElements.length === 0) return dictationCoreAudio;
		const muteElements = [0, 1, 2].filter((element) => hasProperty(muteSelector, element));
		const readScalar = (selector: number, element: number): number | null => {
			const address = makeAddress(selector, outputScope, element);
			const value = new Float32Array(1);
			const size = new Uint32Array([4]);
			const status = symbols.AudioObjectGetPropertyData(
				deviceId,
				dictationFFIPtr(address),
				0,
				null,
				dictationFFIPtr(size),
				dictationFFIPtr(value),
			);
			return status === 0 && Number.isFinite(value[0]) ? value[0] : null;
		};
		const readFlag = (selector: number, element: number): boolean => {
			const address = makeAddress(selector, outputScope, element);
			const value = new Uint32Array(1);
			const size = new Uint32Array([4]);
			const status = symbols.AudioObjectGetPropertyData(
				deviceId,
				dictationFFIPtr(address),
				0,
				null,
				dictationFFIPtr(size),
				dictationFFIPtr(value),
			);
			return status === 0 && value[0] !== 0;
		};
		const writeVolume = (volume: number) => {
			const clamped = Math.min(1, Math.max(0, volume));
			for (const element of volumeElements) {
				const address = makeAddress(volumeSelector, outputScope, element);
				const value = new Float32Array([clamped]);
				symbols.AudioObjectSetPropertyData(
					deviceId,
					dictationFFIPtr(address),
					0,
					null,
					4,
					dictationFFIPtr(value),
				);
			}
		};
		dictationCoreAudio = {
			read: () => {
				const values: number[] = [];
				for (const element of volumeElements) {
					const value = readScalar(volumeSelector, element);
					if (value !== null) values.push(value);
				}
				if (values.length === 0) return null;
				let total = 0;
				for (const value of values) total += value;
				return {
					volume: total / values.length,
					muted: muteElements.some((element) => readFlag(muteSelector, element)),
				};
			},
			write: writeVolume,
		};
	} catch (error) {
		logger.debug("stt: system audio duck unavailable", { error });
	}
	return dictationCoreAudio;
}

function sleepDictationFade(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function animateDictationOutputVolume(
	audio: DictationCoreAudio,
	from: number,
	to: number,
	durationMs: number,
	generation: number,
): Promise<boolean> {
	const startedAt = performance.now();
	while (generation === dictationFadeGeneration) {
		const elapsed = performance.now() - startedAt;
		const progress = durationMs <= 0 ? 1 : Math.min(1, elapsed / durationMs);
		const eased = progress * progress * (3 - 2 * progress);
		audio.write(from + (to - from) * eased);
		if (progress >= 1) return true;
		await sleepDictationFade(Math.min(DICTATION_AUDIO_FRAME_MS, Math.max(1, durationMs - elapsed)));
	}
	return false;
}

async function applyDictationAudioDuck(duck: boolean, generation: number): Promise<void> {
	if (duck) {
		const audio = getDictationCoreAudio();
		if (!audio) return;
		const current = audio.read();
		if (!current) return;
		if (dictationOriginalOutputVolume === null) {
			if (current.muted || current.volume <= 0) return;
			dictationOriginalOutputVolume = current.volume;
		}
		const original = dictationOriginalOutputVolume;
		if (original === null) return;
		const target = Math.max(0, original * DICTATION_AUDIO_DUCK_RATIO);
		await animateDictationOutputVolume(audio, current.volume, target, DICTATION_AUDIO_DUCK_FADE_MS, generation);
		return;
	}
	if (dictationOriginalOutputVolume === null) return;
	const audio = getDictationCoreAudio();
	if (!audio) return;
	const current = audio.read();
	if (!current) return;
	const original = dictationOriginalOutputVolume;
	const completed = await animateDictationOutputVolume(
		audio,
		current.volume,
		original,
		DICTATION_AUDIO_RESTORE_FADE_MS,
		generation,
	);
	if (completed && generation === dictationFadeGeneration) dictationOriginalOutputVolume = null;
}

function setDictationAudioDuck(duck: boolean): Promise<void> {
	if (process.platform !== "darwin") return Promise.resolve();
	if (dictationDesiredAudioDuck === duck) return dictationFadePromise;
	dictationDesiredAudioDuck = duck;
	const generation = ++dictationFadeGeneration;
	dictationFadePromise = applyDictationAudioDuck(duck, generation).catch((error) => {
		logger.debug("stt: system audio duck failed", { error });
	});
	return dictationFadePromise;
}

if (process.platform === "darwin") {
	process.once("exit", () => {
		const originalVolume = dictationOriginalOutputVolume;
		if (originalVolume === null) return;
		dictationOriginalOutputVolume = null;
		dictationFadeGeneration += 1;
		try {
			getDictationCoreAudio()?.write(originalVolume);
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
