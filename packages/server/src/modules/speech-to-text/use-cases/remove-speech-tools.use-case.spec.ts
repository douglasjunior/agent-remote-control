import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubFileSystem } from '../../agent/testing/stub-file-system.port.js';
import { StubProcessRunner } from '../../agent/testing/stub-process-runner.port.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';
import { speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import { InstallSpeechToolsUseCase } from './install-speech-tools.use-case.js';
import { RemoveSpeechToolsUseCase } from './remove-speech-tools.use-case.js';


describe('RemoveSpeechToolsUseCase', () => {
  let files: StubSpeechFiles;
  let runner: StubProcessRunner;
  let settings: StubRuntimeSettings;
  let installation: InstallSpeechToolsUseCase;

  const remove = (platform: NodeJS.Platform = 'linux') => {
    const catalog = speechCatalogOf({ platform });
    const parts = new SpeechPartsService(files, new StubFileSystem(), settings, dataDirectoryAt('/data'), catalog);
    installation = new InstallSpeechToolsUseCase(parts, catalog, new SpeechToolsLockService(runner, catalog), new StubSpeechDownloader(), files, new StubFileSystem(), runner);
    return new RemoveSpeechToolsUseCase(installation, parts, new SpeechToolsLockService(runner, catalog), files);
  };

  beforeEach(() => {
    files = new StubSpeechFiles();
    runner = new StubProcessRunner();
    settings = new StubRuntimeSettings({ STT_MODEL: 'small' });
  });

  it('should delete the speech folder, the model and its encoder', async () => {
    await expect(remove().execute()).resolves.toEqual({ ok: true });

    expect(files.removed).toEqual([
      '/data/speech',
      '/data/models/ggml-small.bin',
      '/data/models/ggml-small.bin.part',
      '/data/models/ggml-small-encoder.mlmodelc',
    ]);
  });

  it('should leave the model file of the person alone', async () => {
    settings.set('STT_MODEL_PATH', '/mine/model.bin');

    await remove().execute();

    expect(files.removed).not.toContain('/mine/model.bin');
  });

  it('should stop a running setup first', async () => {
    const use = remove();
    const events: string[] = [];
    use.execute = use.execute.bind(use);
    installation.cancel = () => events.push('cancel');
    installation.whenIdle = async () => {
      events.push('idle');
    };

    await use.execute();

    expect(events).toEqual(['cancel', 'idle']);
  });

  it('should refuse on Windows while whisper-cli.exe runs, and keep the files', async () => {
    runner.runResult = async () => ({ exitCode: 0, output: 'whisper-cli.exe 1 Console' });

    await expect(remove('win32').execute()).resolves.toEqual({
      ok: false,
      reason: 'Speech recognition is transcribing right now. Try again in a moment.',
    });
    expect(files.removed).toEqual([]);
  });

  it('should report a failure to delete in plain words', async () => {
    files.remove = async () => {
      throw new Error('EBUSY');
    };

    await expect(remove().execute()).resolves.toEqual({ ok: false, reason: 'Speech recognition could not be removed.' });
  });

  it('should report a failure that is not an Error in plain words', async () => {
    files.remove = async () => {
      throw 'busy';
    };

    await expect(remove().execute()).resolves.toEqual({ ok: false, reason: 'Speech recognition could not be removed.' });
  });
});
