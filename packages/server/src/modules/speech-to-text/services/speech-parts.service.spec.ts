import { beforeEach, describe, expect, it } from '@rstest/core';

import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import { SpeechPartsService } from './speech-parts.service.js';


describe('SpeechPartsService', () => {
  let files: StubSpeechFiles;
  let fileSystem: StubFileSystem;
  let settings: StubRuntimeSettings;

  const parts = (catalog = speechCatalogOf()) => new SpeechPartsService(files, fileSystem, settings, dataDirectoryAt('/data'), catalog);

  beforeEach(() => {
    files = new StubSpeechFiles();
    fileSystem = new StubFileSystem();
    settings = new StubRuntimeSettings({ STT_MODEL: 'small' });
  });

  it('should keep everything under DATA_DIR', () => {
    const service = parts();

    expect(service.speechDirectory()).toBe('/data/speech');
    expect(service.binDirectory()).toBe('/data/speech/bin');
    expect(service.modelsDirectory()).toBe('/data/models');
    expect(service.modelFile()).toBe('/data/models/ggml-small.bin');
    expect(service.downloadedModelFile()).toBe('/data/models/ggml-small.bin');
    expect(service.encoderDirectory()).toBe('/data/models/ggml-small-encoder.mlmodelc');
    expect(service.installedExecutable('ffmpeg')).toBe('/data/speech/bin/ffmpeg');
    expect(parts(speechCatalogOf({ platform: 'win32' })).installedExecutable('whisper-cli')).toBe('/data/speech/bin/whisper-cli.exe');
  });

  it('should take STT_MODEL_PATH over the model file', () => {
    settings.set('STT_MODEL_PATH', '/mine/model.bin');

    expect(parts().modelFile()).toBe('/mine/model.bin');
    expect(parts().downloadedModelFile()).toBe('/data/models/ggml-small.bin');
  });

  it('should resolve a binary from the setting, then the bin folder, then the PATH, and none when absent', () => {
    const service = parts();
    expect(service.whisperBin()).toBeNull();

    fileSystem.addBinary('whisper-cli', '/usr/bin/whisper-cli');
    expect(service.whisperBin()).toBe('/usr/bin/whisper-cli');

    files.present.add('/data/speech/bin/whisper-cli');
    expect(service.whisperBin()).toBe('/data/speech/bin/whisper-cli');

    settings.set('STT_WHISPER_BIN', '/opt/whisper');
    expect(service.whisperBin()).toBe('/opt/whisper');
    expect(service.ffmpegBin()).toBeNull();
  });

  it('should list the tools and the model as missing, with the tools unavailable where no archive is published', () => {
    expect(parts().missing()).toEqual([
      { part: 'tools', bytes: TOOLS_ARCHIVE.size, available: true },
      { part: 'model', bytes: 300, available: true },
    ]);
    expect(parts(speechCatalogOf({ tools: undefined })).missing()[0]).toEqual({ part: 'tools', bytes: 0, available: false });
  });

  it('should offer no model download while the tools are missing and not offered', () => {
    expect(parts(speechCatalogOf({ tools: undefined, encoder: true })).missing()).toEqual([
      { part: 'tools', bytes: 0, available: false },
      { part: 'model', bytes: 0, available: false },
      { part: 'encoder', bytes: 0, available: false },
    ]);
  });

  it('should be complete with the binaries from the settings or the PATH and the model file', () => {
    settings.set('STT_WHISPER_BIN', '/opt/whisper');
    fileSystem.addBinary('ffmpeg');
    files.present.add('/data/models/ggml-small.bin');

    expect(parts().missing()).toEqual([]);
  });

  it('should offer the Core ML encoder where the catalog does, with the model or without it', () => {
    const complete = () => {
      settings.set('STT_WHISPER_BIN', '/opt/whisper');
      settings.set('STT_FFMPEG_BIN', '/opt/ffmpeg');
    };
    complete();

    expect(parts(speechCatalogOf({ encoder: true })).missing().map(item => item.part)).toEqual(['model', 'encoder']);

    files.present.add('/data/models/ggml-small.bin');
    expect(parts(speechCatalogOf({ encoder: true })).missing()).toEqual([{ part: 'encoder', bytes: 60, available: true }]);

    files.present.add('/data/models/ggml-small-encoder.mlmodelc');
    expect(parts(speechCatalogOf({ encoder: true })).missing()).toEqual([]);
  });

  it('should not download a model that is not offered or a file of the person, and then ask for no encoder', () => {
    settings.set('STT_WHISPER_BIN', '/opt/whisper');
    settings.set('STT_FFMPEG_BIN', '/opt/ffmpeg');
    settings.set('STT_MODEL', 'large-v3-turbo-q5_0');

    expect(parts(speechCatalogOf({ encoder: true })).missing()).toEqual([{ part: 'model', bytes: 0, available: false }]);

    settings.set('STT_MODEL', 'small');
    settings.set('STT_MODEL_PATH', '/mine/model.bin');
    expect(parts(speechCatalogOf({ encoder: true })).missing()).toEqual([{ part: 'model', bytes: 0, available: false }]);

    files.present.add('/mine/model.bin');
    expect(parts(speechCatalogOf({ encoder: true })).missing()).toEqual([]);
  });
});
