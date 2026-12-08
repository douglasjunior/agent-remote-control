import type { SpeechDevice } from '@agent-remote-control/protocol/speech';
import { Injectable } from '@nestjs/common';

import {
  CUDA_BACKEND_FILES,
  ENCODER_PLATFORM,
  platformKey,
  recommendedModel,
  SPEECH_CUDA_TOOLS,
  SPEECH_MODELS,
  SPEECH_TOOLS,
  type SpeechModelOffer,
  type SpeechToolsArchive,
} from '../constants/speech-downloads.constant.js';


/** What this system can download: its tools archive, the models offered and whether the Core ML encoder applies. */
@Injectable()
export class SpeechCatalogService {
  platform(): NodeJS.Platform {
    return process.platform;
  }

  /** `undefined` while no release publishes tools for this system. */
  toolsArchive(): SpeechToolsArchive | undefined {
    return SPEECH_TOOLS[platformKey(process.platform, process.arch)];
  }

  /** The NVIDIA GPU backend archive; `undefined` while no release publishes it for this system. */
  cudaArchive(): SpeechToolsArchive | undefined {
    return SPEECH_CUDA_TOOLS[platformKey(process.platform, process.arch)];
  }

  /** The file in `bin/` that shows the CUDA backend is installed; `undefined` where CUDA is not offered. */
  cudaBackendFile(): string | undefined {
    return CUDA_BACKEND_FILES[process.platform];
  }

  models(): readonly SpeechModelOffer[] {
    return SPEECH_MODELS;
  }

  /** `undefined` for a model that is not offered. */
  offerOf(model: string): SpeechModelOffer | undefined {
    return SPEECH_MODELS.find(offer => offer.name === model);
  }

  recommendedModel(device: SpeechDevice | null): string {
    return recommendedModel(platformKey(process.platform, process.arch), device);
  }

  encoderOffered(): boolean {
    return platformKey(process.platform, process.arch) === ENCODER_PLATFORM;
  }
}
