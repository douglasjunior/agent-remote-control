/**
 * The tag of the `speech-tools.yml` release that carries the archives below, `speech-tools-<version>`. It is empty
 * until the workflow publishes one.
 */
export const SPEECH_TOOLS_VERSION = '';

export type SpeechToolsArchive = {
  readonly url: string;
  /** SHA-256 of the archive, in lowercase hexadecimal. */
  readonly sha256: string;
  readonly size: number;
};

/**
 * The tools archive of each `<os>-<arch>` (`speech-tools-<os>-<arch>.tar.gz`, `.zip` on Windows): `whisper-cli`,
 * `ffmpeg` and the libraries they load, side by side at the root of the archive. A system without an entry has no
 * downloadable tools part; `STT_WHISPER_BIN`, `STT_FFMPEG_BIN` or binaries on the `PATH` still make it ready.
 */
export const SPEECH_TOOLS: Readonly<Record<string, SpeechToolsArchive>> = {};

export type SpeechModelOffer = {
  readonly name: string;
  /** Approximate size of `ggml-<name>.bin`, for the dialog and the disk check; the download reports the exact one. */
  readonly bytes: number;
  /** Approximate size of `ggml-<name>-encoder.mlmodelc.zip`, the Core ML encoder offered on Apple Silicon. */
  readonly encoderBytes: number;
};

export const SPEECH_MODELS: readonly SpeechModelOffer[] = [
  { name: 'base', bytes: 147_951_465, encoderBytes: 37_900_000 },
  { name: 'small', bytes: 487_601_967, encoderBytes: 163_000_000 },
  { name: 'medium', bytes: 1_533_763_059, encoderBytes: 567_000_000 },
  { name: 'large-v3-turbo', bytes: 1_624_555_275, encoderBytes: 1_170_000_000 },
];

/** Where the Core ML encoder is offered. */
export const ENCODER_PLATFORM = 'darwin-arm64';

const MODELS_BASE_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main';

export const modelUrl = (name: string): string => `${MODELS_BASE_URL}/ggml-${name}.bin`;

export const encoderUrl = (name: string): string => `${MODELS_BASE_URL}/ggml-${name}-encoder.mlmodelc.zip`;

/** `darwin-arm64`, `win32-x64`, `linux-x64`: the key of {@link SPEECH_TOOLS}. */
export const platformKey = (platform: string, arch: string): string => `${platform}-${arch}`;

/** `large-v3-turbo` on Apple Silicon, whose Neural Engine and GPU run it fast, and `small` elsewhere, which keeps a CPU responsive. */
export const recommendedModel = (key: string): string => (key === ENCODER_PLATFORM ? 'large-v3-turbo' : 'small');
