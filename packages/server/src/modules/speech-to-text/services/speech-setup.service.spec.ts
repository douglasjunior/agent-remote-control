import type { SettingKey } from '@agent-remote-control/protocol/settings';
import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, rs } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { SettingsChangeNotifierService } from '../../settings/services/settings-change-notifier.service.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { type SpeechDeviceHarness, speechDevicesOf } from '../testing/speech-device.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';
import { WHISPER_OUTPUT_METAL } from '../testing/whisper-output.fixture.js';
import { InstallSpeechToolsUseCase } from '../use-cases/install-speech-tools.use-case.js';
import { RemoveSpeechToolsUseCase } from '../use-cases/remove-speech-tools.use-case.js';
import { WarmUpSpeechUseCase } from '../use-cases/warm-up-speech.use-case.js';

import { SpeechPartsService } from './speech-parts.service.js';
import { SpeechSetupService } from './speech-setup.service.js';
import { SpeechToolsLockService } from './speech-tools-lock.service.js';


const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

describe('SpeechSetupService', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;
  let settings: StubRuntimeSettings;
  let notifier: SettingsChangeNotifierService;
  let harness: SpeechDeviceHarness;
  let service: SpeechSetupService;
  let changes: number;
  /** What whisper-cli answers to the warm-up. */
  let whisper: () => Promise<{ exitCode: number; output: string }>;

  const whisperRuns = () => runner.runs.filter(run => run.command.endsWith('whisper-cli'));
  const completeInstall = () => ['/data/models/ggml-small.bin', '/data/speech/bin/whisper-cli', '/data/speech/bin/ffmpeg'].forEach(path => files.present.add(path));
  /** Starts the module again, as a restart does. */
  const start = async () => {
    service.onModuleDestroy();
    service.onModuleInit();
    await harness.devices.load();
  };

  beforeEach(async () => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    downloader.onDownload = (url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, url === TOOLS_ARCHIVE.url ? TOOLS_ARCHIVE.sha256 : 'd'.repeat(64));
    };
    runner = new StubProcessRunner();
    whisper = async () => ({ exitCode: 0, output: WHISPER_OUTPUT_METAL });
    runner.runResult = async (command, args) => {
      if (command.endsWith('whisper-cli')) {
        return whisper();
      }
      if (command === 'tar' && args[0] === '-tf') {
        return { exitCode: 0, output: 'bin/whisper-cli\n' };
      }
      files.present.add('/data/speech/bin/whisper-cli');
      files.present.add('/data/speech/bin/ffmpeg');
      return { exitCode: 0, output: '' };
    };
    settings = new StubRuntimeSettings({ STT_MODEL: 'small' });
    notifier = new SettingsChangeNotifierService();
    const catalog = speechCatalogOf();
    const fileSystem = new StubFileSystem();
    harness = speechDevicesOf({ catalog, files, runner, settings });
    const parts = new SpeechPartsService(files, fileSystem, settings, dataDirectoryAt('/data'), catalog);
    const lock = new SpeechToolsLockService(runner, catalog);
    const warmUp = new WarmUpSpeechUseCase(parts, harness.devices, settings, files, fileSystem, runner);
    const installation = new InstallSpeechToolsUseCase(parts, catalog, lock, harness.devices, warmUp, downloader, files, fileSystem, runner, serverEnvironmentOf(3000));
    service = new SpeechSetupService(
      parts,
      installation,
      new RemoveSpeechToolsUseCase(installation, parts, lock, harness.devices, files),
      warmUp,
      harness.devices,
      settings,
      notifier,
    );
    service.onModuleInit();
    await harness.devices.load();
    changes = 0;
    service.onChange(() => changes++);
  });

  it('should return from the module init before the device records load, then tell the listeners', async () => {
    const load = deferred<void>();
    rs.spyOn(harness.devices, 'load').mockReturnValue(load.promise);
    service.onModuleDestroy();
    service.onModuleInit();
    const before = changes;

    load.resolve();

    await rs.waitFor(() => expect(changes).toBeGreaterThan(before));
  });

  it('should log device records that cannot be read and leave the server running', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rs.spyOn(harness.devices, 'load').mockRejectedValue(new Error('locked'));
    const refresh = rs.spyOn(harness.devices, 'needsWarmUp');

    service.onModuleInit();

    await rs.waitFor(() => expect(warn).toHaveBeenCalledWith('speech_devices_unreadable: locked'));
    expect(refresh).not.toHaveBeenCalled();
  });

  it('should log a device read that fails without an Error', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rs.spyOn(harness.devices, 'load').mockRejectedValue('locked');

    service.onModuleInit();

    await rs.waitFor(() => expect(warn).toHaveBeenCalledWith('speech_devices_unreadable: locked'));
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
    service.onChange(() => states.push(JSON.stringify(service.state())));

    await service.install();

    expect(service.state()).toEqual({ state: 'ready' });
    expect(states[0]).toContain('"installing"');
    expect(states).toContain('{"state":"installing","part":"warmup","progress":1}');
    expect(states.at(-1)).toBe('{"state":"ready"}');
    expect(harness.devices.current()).toEqual({ kind: 'metal' });
  });

  it('should pass the options of the install on', async () => {
    completeInstall();

    await service.install({ cuda: true });

    expect(whisperRuns()).toHaveLength(1);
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

  it('should ignore a failure that is stale because nothing is missing any more', async () => {
    files.free = 1;
    await service.install();
    expect(service.state().state).toBe('failed');

    completeInstall();

    expect(service.state()).toEqual({ state: 'ready' });
  });

  it('should keep a warm-up failure visible while nothing is missing', async () => {
    whisper = async () => ({ exitCode: 1, output: 'crash' });

    await service.install();

    expect(service.state()).toMatchObject({ state: 'failed', reason: 'Speech recognition was installed but did not run on this computer.' });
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
    expect(changes).toBeGreaterThanOrEqual(1);

    files.remove = async () => {
      throw new Error('EBUSY');
    };
    await service.remove();
    expect(service.state()).toMatchObject({ state: 'failed', reason: 'Speech recognition could not be removed.' });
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

  describe('finding the device without a setup', () => {
    it('should warm up on start when everything is installed and no device is known, without a progress step', async () => {
      completeInstall();
      const states: string[] = [];
      service.onChange(() => states.push(service.state().state));

      await start();
      await rs.waitFor(() => expect(harness.devices.current()).toEqual({ kind: 'metal' }));

      expect(whisperRuns()).toHaveLength(1);
      expect(states).not.toContain('installing');
      expect(changes).toBeGreaterThan(0);
    });

    it('should not warm up again on the next start while the device is known and the driver is the same', async () => {
      completeInstall();
      await start();
      await rs.waitFor(() => expect(harness.devices.current()).not.toBeNull());

      await start();

      expect(whisperRuns()).toHaveLength(1);
    });

    it.each([
      ['something is missing', () => undefined],
      [
        'speech recognition is turned off', () => {
          completeInstall();
          settings.set('STT_PROVIDER', 'none');
        },
      ],
    ])('should not warm up on start when %s', async (_name, arrange) => {
      arrange();

      await start();

      expect(whisperRuns()).toEqual([]);
      expect(harness.devices.current()).toBeNull();
    });

    it('should look again, even with a device known, when STT_DEVICE changes, and show a failure of that', async () => {
      completeInstall();
      await start();
      await rs.waitFor(() => expect(harness.devices.current()).not.toBeNull());

      settings.set('STT_DEVICE', 'gpu');
      whisper = async () => ({ exitCode: 1, output: 'no gpu' });
      notifier.notify(['STT_DEVICE']);
      await rs.waitFor(() => expect(service.state().state).toBe('failed'));

      expect(whisperRuns()).toHaveLength(2);
      expect(service.state()).toMatchObject({
        state: 'failed',
        reason: 'The GPU could not run speech recognition, and the speech device is set to use one.',
      });

      settings.set('STT_DEVICE', 'auto');
      whisper = async () => ({ exitCode: 0, output: WHISPER_OUTPUT_METAL });
      notifier.notify(['STT_DEVICE']);
      await rs.waitFor(() => expect(whisperRuns()).toHaveLength(3));

      await rs.waitFor(() => expect(service.state()).toEqual({ state: 'ready' }));
    });

    it('should run one look at a time', async () => {
      completeInstall();
      let release!: () => void;
      whisper = () => new Promise((resolve) => {
        release = () => resolve({ exitCode: 0, output: WHISPER_OUTPUT_METAL });
      });
      await start();
      await rs.waitFor(() => expect(whisperRuns()).toHaveLength(1));

      notifier.notify(['STT_DEVICE']);
      release();
      await rs.waitFor(() => expect(harness.devices.current()).not.toBeNull());

      expect(whisperRuns()).toHaveLength(1);
    });

    it('should not look while a setup runs', async () => {
      completeInstall();
      let release!: () => void;
      whisper = () => new Promise((resolve) => {
        release = () => resolve({ exitCode: 0, output: WHISPER_OUTPUT_METAL });
      });
      const installing = service.install();
      await rs.waitFor(() => expect(whisperRuns()).toHaveLength(1));

      notifier.notify(['STT_DEVICE']);
      expect(whisperRuns()).toHaveLength(1);

      release();
      await installing;
    });

    it('should log a look that failed for another reason and carry on', async () => {
      completeInstall();
      whisper = async () => {
        throw new Error('spawn EACCES');
      };

      await start();
      await rs.waitFor(() => expect(whisperRuns()).toHaveLength(1));

      expect(service.state()).toEqual({ state: 'ready' });
    });

    it('should log a look that failed with something that is not an Error', async () => {
      completeInstall();
      whisper = async () => {
        throw 'denied';
      };

      await start();
      await rs.waitFor(() => expect(whisperRuns()).toHaveLength(1));

      expect(service.state()).toEqual({ state: 'ready' });
    });
  });
});
