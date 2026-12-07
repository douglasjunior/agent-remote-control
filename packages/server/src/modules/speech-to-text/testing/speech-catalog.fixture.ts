import type { SpeechModelOffer, SpeechToolsArchive } from '../constants/speech-downloads.constant.js';
import type { SpeechCatalogService } from '../services/speech-catalog.service.js';


export const TOOLS_ARCHIVE: SpeechToolsArchive = { url: 'https://example.test/speech-tools-linux-x64.tar.gz', sha256: 'a'.repeat(64), size: 1000 };

export const CUDA_ARCHIVE: SpeechToolsArchive = { url: 'https://example.test/speech-tools-cuda-linux-x64.tar.gz', sha256: 'c'.repeat(64), size: 600 };

export const MODEL_OFFERS: readonly SpeechModelOffer[] = [
  { name: 'base', bytes: 100, sha256: 'd'.repeat(64), encoderBytes: 20, encoderSha256: 'f'.repeat(64) },
  { name: 'small', bytes: 300, sha256: 'd'.repeat(64), encoderBytes: 60, encoderSha256: 'f'.repeat(64) },
];

/** A system with a tools archive unless `tools: undefined`, the Core ML encoder with `encoder` and Windows' file lock with `platform: 'win32'`. */
export function speechCatalogOf(options: {
  readonly platform?: NodeJS.Platform;
  readonly tools?: SpeechToolsArchive | undefined;
  readonly encoder?: boolean;
  readonly cuda?: SpeechToolsArchive;
  /** A system with no file that shows the CUDA backend. */
  readonly cudaBackend?: false;
} = {}): SpeechCatalogService {
  const tools = 'tools' in options ? options.tools : TOOLS_ARCHIVE;
  return {
    platform: () => options.platform ?? 'linux',
    toolsArchive: () => tools,
    cudaArchive: () => options.cuda,
    cudaBackendFile: () => (options.cudaBackend === false ? undefined : options.platform === 'win32' ? 'ggml-cuda.dll' : 'libggml-cuda.so'),
    models: () => MODEL_OFFERS,
    offerOf: model => MODEL_OFFERS.find(offer => offer.name === model),
    recommendedModel: device => (device?.kind === 'cuda' ? 'large-v3-turbo' : 'small'),
    encoderOffered: () => options.encoder ?? false,
  };
}
