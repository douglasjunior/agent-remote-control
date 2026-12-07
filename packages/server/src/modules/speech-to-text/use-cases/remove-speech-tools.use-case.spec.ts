import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';
import { speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { type SpeechDeviceHarness, speechDevicesOf } from '../testing/speech-device.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import { InstallSpeechToolsUseCase } from './install-speech-tools.use-case.js';
import { RemoveSpeechToolsUseCase } from './remove-speech-tools.use-case.js';
import { WarmUpSpeechUseCase } from './warm-up-speech.use-case.js';


describe('RemoveSpeechToolsUseCase', () => {
  let files: StubSpeechFiles;
  let runner: StubProcessRunner;
  let settings: StubRuntimeSettings;
  let installation: InstallSpeechToolsUseCase;
  let harness: SpeechDeviceHarness;
  let downloader: StubSpeechDownloader;

  const remove = (platform: NodeJS.Platform = 'linux') => {
    const catalog = speechCatalogOf({ platform });
    const parts = new SpeechPartsService(files, new StubFileSystem(), settings, dataDirectoryAt('/data'), catalog);
    harness = speechDevicesOf({ catalog, files, runner, settings });
    const warmUp = new WarmUpSpeechUseCase(parts, harness.devices, settings, files, new StubFileSystem(), runner);
    installation = new InstallSpeechToolsUseCase(
      parts,
      catalog,
      new SpeechToolsLockService(runner, catalog),
      harness.devices,
      warmUp,
      downloader,
      files,
      new StubFileSystem(),
      runner,
      serverEnvironmentOf(3000),
    );
    return new RemoveSpeechToolsUseCase(installation, parts, new SpeechToolsLockService(runner, catalog), harness.devices, files);
  };

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    runner = new StubProcessRunner();
    settings = new StubRuntimeSettings({ STT_MODEL: 'small' });
  });

  it('should delete the speech folder, the model and its encoder', async () => {
    await expect(remove().execute()).resolves.toEqual({ ok: true });

    expect(files.removed).toEqual([
      '/data/speech',
      '/data/models/ggml-small.bin',
      '/data/models/ggml-small-encoder.mlmodelc',
      '/data/models/ggml-small.bin.part',
      '/data/models/ggml-small.bin.part.etag',
      '/data/models/ggml-small-encoder.mlmodelc.zip.part',
      '/data/models/ggml-small-encoder.mlmodelc.zip.part.etag',
    ]);
  });

  it('should leave the model file of the person alone', async () => {
    settings.set('STT_MODEL_PATH', '/mine/model.bin');

    await remove().execute();

    expect(files.removed).not.toContain('/mine/model.bin');
  });

  it('should stop a running setup first and delete once it has ended', async () => {
    const use = remove();
    let reachDownload!: () => void;
    const reachedDownload = new Promise<void>((resolve) => {
      reachDownload = resolve;
    });
    downloader.onDownload = (_url, _path, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        expect(files.removed).toEqual([]);
        reject(new Error('aborted'));
      });
      reachDownload();
    });
    const setup = installation.execute();
    await reachedDownload;

    await expect(use.execute()).resolves.toEqual({ ok: true });

    await expect(setup).resolves.toMatchObject({ cancelled: true });
    expect(files.removed).toContain('/data/speech');
  });

  it('should start a setup requested during the removal after it', async () => {
    const use = remove();
    const events: string[] = [];
    files.remove = async (path) => {
      events.push(`remove ${path}`);
    };
    downloader.onDownload = () => {
      events.push('download');
    };

    const removal = use.execute();
    const setup = installation.execute();
    await Promise.all([removal, setup]);

    expect(events.at(0)).toBe('remove /data/speech');
    expect(events.indexOf('download')).toBeGreaterThan(events.indexOf('remove /data/models/ggml-small-encoder.mlmodelc'));
  });

  it('should forget the device that was found', async () => {
    const use = remove();
    await harness.devices.recordRun('whisper_backend_init_gpu: using Metal backend');
    expect(harness.devices.current()).toEqual({ kind: 'metal' });

    await use.execute();

    expect(harness.devices.current()).toBeNull();
  });

  it('should refuse on Windows while whisper-cli.exe or ffmpeg.exe runs, and keep the files', async () => {
    runner.runResult = async (_command, args) => ({ exitCode: 0, output: args[1]!.includes('ffmpeg') ? 'ffmpeg.exe 1 Console' : '' });

    await expect(remove('win32').execute()).resolves.toMatchObject({
      ok: false,
      reason: 'Speech recognition is transcribing right now. Try again in a moment.',
    });
    expect(files.removed).toEqual([]);
  });

  it('should report a failure to delete in plain words', async () => {
    files.remove = async () => {
      throw new Error('EBUSY');
    };

    await expect(remove().execute()).resolves.toMatchObject({ ok: false, reason: 'Speech recognition could not be removed.' });
  });

  it('should report a failure that is not an Error in plain words', async () => {
    files.remove = async () => {
      throw 'busy';
    };

    await expect(remove().execute()).resolves.toMatchObject({ ok: false, reason: 'Speech recognition could not be removed.' });
  });
});
