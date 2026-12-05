import { describe, expect, it } from '@rstest/core';

import type { SpeechStatus } from '../../connection/connection-context.js';

import { formatDownloadSize, installSize, isInstallable, needsSetup } from './speech-format.js';


const speech = (setup: SpeechStatus['setup']): SpeechStatus => ({ setup, model: 'small', models: [] });

describe('speech format', () => {
  it.each([
    [4_000_000, 'about 10 MB'],
    [487_601_967, 'about 490 MB'],
    [999_000_000, 'about 1000 MB'],
    [1_624_555_275, 'about 1.6 GB'],
  ])('should write %d bytes as %s', (bytes, text) => {
    expect(formatDownloadSize(bytes)).toBe(text);
  });

  it('should total the parts that can be downloaded', () => {
    const setup = {
      state: 'missing',
      parts: [{ part: 'tools', bytes: 0, available: false }, { part: 'model', bytes: 487_601_967, available: true }],
      bytes: 487_601_967,
    } as const;

    expect(isInstallable(setup)).toBe(true);
    expect(installSize(setup)).toBe('about 490 MB');
    expect(isInstallable({ state: 'missing', parts: [{ part: 'tools', bytes: 0, available: false }], bytes: 0 })).toBe(false);
  });

  it('should need a setup only while something can be installed, runs or failed', () => {
    expect(needsSetup(null)).toBe(false);
    expect(needsSetup(speech({ state: 'ready' }))).toBe(false);
    expect(needsSetup(speech({ state: 'disabled' }))).toBe(false);
    expect(needsSetup(speech({ state: 'missing', parts: [{ part: 'tools', bytes: 0, available: false }], bytes: 0 }))).toBe(false);
    expect(needsSetup(speech({ state: 'missing', parts: [{ part: 'model', bytes: 1, available: true }], bytes: 1 }))).toBe(true);
    expect(needsSetup(speech({ state: 'installing', part: 'tools', progress: 0 }))).toBe(true);
    expect(needsSetup(speech({ state: 'failed', reason: 'x' }))).toBe(true);
  });
});
