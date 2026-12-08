import { describe, expect, it } from '@rstest/core';

import { platformKey, SPEECH_MODELS, SPEECH_TOOLS } from '../constants/speech-downloads.constant.js';

import { SpeechCatalogService } from './speech-catalog.service.js';


describe('SpeechCatalogService', () => {
  const catalog = new SpeechCatalogService();

  it('should read the system it runs on', () => {
    expect(catalog.platform()).toBe(process.platform);
    expect(catalog.models()).toBe(SPEECH_MODELS);
    expect(catalog.recommendedModel(null)).toBe(process.platform === 'darwin' && process.arch === 'arm64' ? 'large-v3-turbo' : 'small');
    expect(catalog.encoderOffered()).toBe(process.platform === 'darwin' && process.arch === 'arm64');
  });

  it('should find the offer of a model by its name', () => {
    expect(catalog.offerOf('small')).toBe(SPEECH_MODELS.find(offer => offer.name === 'small'));
    expect(catalog.offerOf('huge')).toBeUndefined();
  });

  it('should recommend the large model for a GPU with the memory for it, whatever the system', () => {
    expect(catalog.recommendedModel({ kind: 'cuda', name: 'RTX', memoryMb: 12288 })).toBe('large-v3-turbo');
    expect(catalog.recommendedModel({ kind: 'cpu' })).toBe(process.platform === 'darwin' && process.arch === 'arm64' ? 'large-v3-turbo' : 'small');
  });

  it('should offer the tools archive of the system it runs on', () => {
    expect(catalog.toolsArchive()).toBe(SPEECH_TOOLS[platformKey(process.platform, process.arch)]);
  });
});
