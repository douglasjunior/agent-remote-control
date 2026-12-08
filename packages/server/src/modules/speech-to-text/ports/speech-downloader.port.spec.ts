import { describe, expect, it } from '@rstest/core';

import { ISpeechDownloaderPort } from './speech-downloader.port.js';


describe('speech-downloader.port', () => {
  it('should define ISpeechDownloaderPort symbol for dependency injection', () => {
    expect(typeof ISpeechDownloaderPort).toBe('symbol');
    expect(ISpeechDownloaderPort.description).toBe('ISpeechDownloaderPort');
  });
});
