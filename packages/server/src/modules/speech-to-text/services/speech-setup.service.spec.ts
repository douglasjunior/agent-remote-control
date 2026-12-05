import type { SettingKey } from '@agent-remote-control/protocol/settings';
import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubFileSystem } from '../../agent/testing/stub-file-system.port.js';
import { StubProcessRunner } from '../../agent/testing/stub-process-runner.port.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { SettingsChangeNotifierService } from '../../settings/services/settings-change-notifier.service.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { modelUrl } from '../constants/speech-downloads.constant.js';
import { speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';
import { InstallSpeechToolsUseCase } from '../use-cases/install-speech-tools.use-case.js';
import { RemoveSpeechToolsUseCase } from '../use-cases/remove-speech-tools.use-case.js';

import { SpeechPartsService } from './speech-parts.service.js';
import { SpeechSetupService } from './speech-setup.service.js';
import { SpeechToolsLockService } from './speech-tools-lock.service.js';


describe('SpeechSetupService', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let settings: StubRuntimeSettings;
  let notifier: SettingsChangeNotifierService;
  let service: SpeechSetupService;
  let changes: number;

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    downloader.checksums = { [modelUrl('small')]: 'b'.repeat(64) };
    downloader.onDownload = (url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, url === TOOLS_ARCHIVE.url ? TOOLS_ARCHIVE.sha256 : 'b'.repeat(64));
    };
    const runner = new StubProcessRunner();
    runner.runResult = async () => {
      files.present.add('/data/speech/bin/whisper-cli');
      files.present.add('/data/speech/bin/ffmpeg');
      return { exitCode: 0, output: '' };
    };
    settings = new StubRuntimeSettings({ STT_MODEL: 'small' });
    notifier = new SettingsChangeNotifierService();
    const catalog = speechCatalogOf();
    const parts = new SpeechPartsService(files, new StubFileSystem(), settings, dataDirectoryAt('/data'), catalog);
    const lock = new SpeechToolsLockService(runner, catalog);
    const installation = new InstallSpeechToolsUseCase(parts, catalog, lock, downloader, files, new StubFileSystem(), runner);
    service = new SpeechSetupService(parts, installation, new RemoveSpeechToolsUseCase(installation, parts, lock, files), settings, notifier);
    service.onModuleInit();
    changes = 0;
    service.onChange(() => changes++);
  });

  it('should report the parts to download and their total while speech recognition is missing', () => {
    expect(service.state()).toEqual({
      state: 'missing',
      parts: [{ part: 'tools', bytes: 1000, available: true }, { part: 'model', bytes: 300, available: true }],
      bytes: 1300,
    });
  });

  it('should install, going through installing to ready, and tell the listeners', async () => {
    const states: string[] = [];
    service.onChange(() => states.push(service.state().state));

    await service.install();

    expect(service.state()).toEqual({ state: 'ready' });
    expect(states[0]).toBe('installing');
    expect(states.at(-1)).toBe('ready');
  });

  it('should fail with the reason, keep it until the next install and clear it when the model setting changes', async () => {
    files.free = 1;

    await service.install();

    expect(service.state()).toMatchObject({ state: 'failed', reason: expect.stringContaining('not enough free disk space') });

    notifier.notify(['STT_LANGUAGE' as SettingKey]);
    await Promise.resolve();
    expect(service.state().state).toBe('failed');

    notifier.notify(['STT_MODEL']);
    await Promise.resolve();
    expect(service.state().state).toBe('missing');
  });

  it('should treat a cancelled setup as not failed', async () => {
    downloader.onDownload = (_url, _path, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
      service.cancel();
    });

    await service.install();

    expect(service.state().state).toBe('missing');
  });

  it('should be disabled without installing when STT_PROVIDER is none', async () => {
    settings.set('STT_PROVIDER', 'none');

    await service.install();

    expect(service.state()).toEqual({ state: 'disabled' });
    expect(downloader.downloads).toEqual([]);
  });

  it('should remove what was installed and surface a failure to remove', async () => {
    await service.install();
    changes = 0;

    await service.remove();
    expect(files.removed).toContain('/data/speech');
    expect(changes).toBe(1);

    files.remove = async () => {
      throw new Error('EBUSY');
    };
    await service.remove();
    expect(service.state()).toEqual({ state: 'failed', reason: 'Speech recognition could not be removed.' });
  });

  it('should stop listening when the module is destroyed or a listener unsubscribes', async () => {
    const unsubscribe = service.onChange(() => changes++);
    unsubscribe();
    service.onModuleDestroy();
    changes = 0;

    notifier.notify(['STT_MODEL']);
    await Promise.resolve();
    await service.install();

    expect(changes).toBe(1);
  });
});
