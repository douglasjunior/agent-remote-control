import { describe, expect, it } from '@rstest/core';

import {
  encoderUrl,
  modelUrl,
  platformKey,
  recommendedModel,
  SPEECH_MODELS,
  SPEECH_TOOLS,
  SPEECH_TOOLS_VERSION,
} from './speech-downloads.constant.js';


describe('speech downloads', () => {
  it('should build the Hugging Face URLs of a model and of its Core ML encoder', () => {
    expect(modelUrl('small')).toBe('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin');
    expect(encoderUrl('small')).toBe('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-encoder.mlmodelc.zip');
  });

  it('should offer base, small, medium and large-v3-turbo', () => {
    expect(SPEECH_MODELS.map(model => model.name)).toEqual(['base', 'small', 'medium', 'large-v3-turbo']);
  });

  it('should key the tools by os and architecture and recommend large-v3-turbo only on Apple Silicon', () => {
    expect(platformKey('win32', 'x64')).toBe('win32-x64');
    expect(recommendedModel('darwin-arm64')).toBe('large-v3-turbo');
    expect(recommendedModel('linux-x64')).toBe('small');
  });

  it('should hold only real checksums: a SHA-256 for each archive of a published release', () => {
    for (const [key, archive] of Object.entries(SPEECH_TOOLS)) {
      expect(SPEECH_TOOLS_VERSION, key).not.toBe('');
      expect(archive.sha256, key).toMatch(/^[0-9a-f]{64}$/);
      expect(archive.url, key).toContain(`speech-tools-${SPEECH_TOOLS_VERSION}/speech-tools-${key}.`);
      expect(archive.size, key).toBeGreaterThan(0);
    }
  });
});
