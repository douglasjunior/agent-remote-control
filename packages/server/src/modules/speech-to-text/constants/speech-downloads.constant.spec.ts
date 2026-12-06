import { describe, expect, it } from '@rstest/core';

import {
  CUDA_BACKEND_FILES,
  encoderUrl,
  modelUrl,
  platformKey,
  recommendedModel,
  SPEECH_CUDA_TOOLS,
  SPEECH_MODELS,
  SPEECH_TOOLS,
  SPEECH_TOOLS_VERSION,
} from './speech-downloads.constant.js';


describe('speech downloads', () => {
  it('should build the Hugging Face URLs of a model and of its Core ML encoder', () => {
    expect(modelUrl('small')).toBe('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin');
    expect(encoderUrl('small')).toBe('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small-encoder.mlmodelc.zip');
  });

  it('should pin the checksum and exact size of every model and encoder', () => {
    for (const model of SPEECH_MODELS) {
      expect(model.sha256, model.name).toMatch(/^[0-9a-f]{64}$/);
      expect(model.encoderSha256, model.name).toMatch(/^[0-9a-f]{64}$/);
      expect(model.bytes, model.name).toBeGreaterThan(0);
      expect(model.encoderBytes, model.name).toBeGreaterThan(0);
    }
  });

  it('should offer base, small, medium and large-v3-turbo', () => {
    expect(SPEECH_MODELS.map(model => model.name)).toEqual(['base', 'small', 'medium', 'large-v3-turbo']);
  });

  it('should key the tools by os and architecture and recommend large-v3-turbo only on Apple Silicon', () => {
    expect(platformKey('win32', 'x64')).toBe('win32-x64');
    expect(recommendedModel('darwin-arm64', null)).toBe('large-v3-turbo');
    expect(recommendedModel('linux-x64', null)).toBe('small');
  });

  it('should recommend large-v3-turbo on a GPU with at least 4 GB, and small on a smaller or unmeasured one', () => {
    expect(recommendedModel('win32-x64', { kind: 'cuda', name: 'RTX 3060', memoryMb: 12288 })).toBe('large-v3-turbo');
    expect(recommendedModel('linux-x64', { kind: 'vulkan', name: 'RX 6600', memoryMb: 4096 })).toBe('large-v3-turbo');
    expect(recommendedModel('linux-x64', { kind: 'vulkan', name: 'RX 560', memoryMb: 2048 })).toBe('small');
    expect(recommendedModel('linux-x64', { kind: 'vulkan', name: 'Intel UHD' })).toBe('small');
    expect(recommendedModel('linux-x64', { kind: 'cpu' })).toBe('small');
  });

  it('should hold only real checksums for the CUDA archives too, named by os', () => {
    for (const [key, archive] of Object.entries(SPEECH_CUDA_TOOLS)) {
      expect(SPEECH_TOOLS_VERSION, key).not.toBe('');
      expect(archive.sha256, key).toMatch(/^[0-9a-f]{64}$/);
      expect(archive.url, key).toContain(`speech-tools-${SPEECH_TOOLS_VERSION}/speech-tools-cuda-${key}.`);
      expect(archive.size, key).toBeGreaterThan(0);
    }
    expect(Object.keys(CUDA_BACKEND_FILES)).toEqual(['win32', 'linux']);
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
