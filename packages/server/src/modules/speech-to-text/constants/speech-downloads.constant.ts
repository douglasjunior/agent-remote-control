import type { SpeechDevice } from '@agent-remote-control/protocol/speech';

/** The tag of the `speech-tools.yml` release that carries the archives below, `speech-tools-<version>`. */
export const SPEECH_TOOLS_VERSION = '1';

export type SpeechToolsArchive = {
  readonly url: string;
  /** SHA-256 of the archive, in lowercase hexadecimal. */
  readonly sha256: string;
  readonly size: number;
};

/**
 * The tools archive of each `<os>-<arch>` (`speech-tools-<os>-<arch>.tar.gz`, `.zip` on Windows): `whisper-cli`,
 * `ffmpeg` and the libraries they load, in a `bin/` folder at the root of the archive. whisper.cpp runs on the GPU of any
 * vendor there (Vulkan on Windows and Linux, Metal and Core ML on Apple Silicon) and on the CPU without one. A system
 * without an entry has no downloadable tools part; `STT_WHISPER_BIN`, `STT_FFMPEG_BIN` or binaries on the `PATH` still
 * make it ready.
 */
export const SPEECH_TOOLS: Readonly<Record<string, SpeechToolsArchive>> = {
  'darwin-arm64': {
    url: 'https://github.com/douglasjunior/agent-remote-control/releases/download/speech-tools-1/speech-tools-darwin-arm64.tar.gz',
    sha256: '90ca5af55bb144caf12d82d37c94a544e28aed1bb14f3687c6b85583f4da0564',
    size: 2213625,
  },
  'darwin-x64': {
    url: 'https://github.com/douglasjunior/agent-remote-control/releases/download/speech-tools-1/speech-tools-darwin-x64.tar.gz',
    sha256: '32cd714dbae2eba61da0baef3ff8b7d812e6260cc500ebb6e1e33a6b41a036fb',
    size: 2350651,
  },
  'linux-x64': {
    url: 'https://github.com/douglasjunior/agent-remote-control/releases/download/speech-tools-1/speech-tools-linux-x64.tar.gz',
    sha256: '1363e7424a9eb3251b41acb42d5198416eab6c795dd3578c53fcc08103fe7478',
    size: 18376522,
  },
  'win32-x64': {
    url: 'https://github.com/douglasjunior/agent-remote-control/releases/download/speech-tools-1/speech-tools-win32-x64.zip',
    sha256: '81d112aea05a31b1e590c4a6b6b73562679aa33f1200d995b22f4fb314f7ba43',
    size: 16283858,
  },
};

/** Memory a GPU needs to run `large-v3-turbo` comfortably. */
export const GPU_MODEL_MEMORY_MB = 4096;

export type SpeechModelOffer = {
  readonly name: string;
  /** Exact size of `ggml-<name>.bin`. */
  readonly bytes: number;
  /** SHA-256 of `ggml-<name>.bin`, in lowercase hexadecimal; a download that differs is discarded. */
  readonly sha256: string;
  /** Exact size of `ggml-<name>-encoder.mlmodelc.zip`, the Core ML encoder offered on Apple Silicon. */
  readonly encoderBytes: number;
  /** SHA-256 of the encoder archive, in lowercase hexadecimal. */
  readonly encoderSha256: string;
};

/** Pinned from the `lfs.oid` and `size` that `https://huggingface.co/api/models/ggerganov/whisper.cpp/tree/main` lists. */
export const SPEECH_MODELS: readonly SpeechModelOffer[] = [
  {
    name: 'base',
    bytes: 147_951_465,
    sha256: '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe',
    encoderBytes: 37_922_638,
    encoderSha256: '7e6ab77041942572f239b5b602f8aaa1c3ed29d73e3d8f20abea03a773541089',
  },
  {
    name: 'small',
    bytes: 487_601_967,
    sha256: '1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b',
    encoderBytes: 163_083_239,
    encoderSha256: 'de43fb9fed471e95c19e60ae67575c2bf09e8fb607016da171b06ddad313988b',
  },
  {
    name: 'medium',
    bytes: 1_533_763_059,
    sha256: '6c14d5adee5f86394037b4e4e8b59f1673b6cee10e3cf0b11bbdbee79c156208',
    encoderBytes: 567_829_413,
    encoderSha256: '79b0b8d436d47d3f24dd3afc91f19447dd686a4f37521b2f6d9c30a642133fbd',
  },
  {
    name: 'large-v3-turbo',
    bytes: 1_624_555_275,
    sha256: '1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69',
    encoderBytes: 1_173_393_014,
    encoderSha256: '84bedfe895bd7b5de6e8e89a0803dfc5addf8c0c5bc4c937451716bf7cf7988a',
  },
];

/** Where the Core ML encoder is offered. */
export const ENCODER_PLATFORM = 'darwin-arm64';

const MODELS_BASE_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main';

export const modelUrl = (name: string): string => `${MODELS_BASE_URL}/ggml-${name}.bin`;

export const encoderUrl = (name: string): string => `${MODELS_BASE_URL}/ggml-${name}-encoder.mlmodelc.zip`;

/** `darwin-arm64`, `win32-x64`, `linux-x64`: the key of {@link SPEECH_TOOLS}. */
export const platformKey = (platform: string, arch: string): string => `${platform}-${arch}`;

/**
 * `large-v3-turbo` on Apple Silicon, whose Neural Engine and GPU run it fast, and on a Vulkan GPU, or the CUDA GPU of a
 * `whisper-cli` the user provides, with at least {@link GPU_MODEL_MEMORY_MB}; `small` elsewhere, which keeps a CPU
 * responsive.
 */
export function recommendedModel(key: string, device: SpeechDevice | null): string {
  const gpu = device?.kind === 'vulkan' || device?.kind === 'cuda';
  return key === ENCODER_PLATFORM || (gpu && (device.memoryMb ?? 0) >= GPU_MODEL_MEMORY_MB) ? 'large-v3-turbo' : 'small';
}
