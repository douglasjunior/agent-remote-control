import { describe, expect, it } from '@rstest/core';

import { ISpeechFilesPort } from './speech-files.port.js';


describe('speech-files.port', () => {
  it('should define ISpeechFilesPort symbol for dependency injection', () => {
    expect(typeof ISpeechFilesPort).toBe('symbol');
    expect(ISpeechFilesPort.description).toBe('ISpeechFilesPort');
  });
});
