import { describe, expect, it } from '@rstest/core';

import { SPEECH_MODELS } from '../constants/speech-downloads.constant.js';

import { SpeechCatalogService } from './speech-catalog.service.js';


describe('SpeechCatalogService', () => {
  const catalog = new SpeechCatalogService();

  it('should read the system it runs on', () => {
    expect(catalog.platform()).toBe(process.platform);
    expect(catalog.models()).toBe(SPEECH_MODELS);
    expect(catalog.recommendedModel()).toBe(process.platform === 'darwin' && process.arch === 'arm64' ? 'large-v3-turbo' : 'small');
    expect(catalog.encoderOffered()).toBe(process.platform === 'darwin' && process.arch === 'arm64');
  });

  it('should have no tools archive until a release publishes one', () => {
    expect(catalog.toolsArchive()).toBeUndefined();
  });
});
