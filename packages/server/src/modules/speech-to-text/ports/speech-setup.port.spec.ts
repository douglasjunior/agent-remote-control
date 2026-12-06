import { describe, expect, it } from '@rstest/core';

import { ISpeechSetupPort } from './speech-setup.port.js';


describe('speech-setup.port', () => {
  it('should define ISpeechSetupPort symbol for dependency injection', () => {
    expect(typeof ISpeechSetupPort).toBe('symbol');
    expect(ISpeechSetupPort.description).toBe('ISpeechSetupPort');
  });
});
