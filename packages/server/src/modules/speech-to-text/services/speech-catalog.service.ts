import { Injectable } from '@nestjs/common';

import {
  ENCODER_PLATFORM,
  platformKey,
  recommendedModel,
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

  models(): readonly SpeechModelOffer[] {
    return SPEECH_MODELS;
  }

  recommendedModel(): string {
    return recommendedModel(platformKey(process.platform, process.arch));
  }

  encoderOffered(): boolean {
    return platformKey(process.platform, process.arch) === ENCODER_PLATFORM;
  }
}
