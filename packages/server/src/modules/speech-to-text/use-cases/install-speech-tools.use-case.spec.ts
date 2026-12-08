import type { SettingValues } from '@agent-remote-control/protocol/settings';
import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { encoderUrl, modelUrl } from '../constants/speech-downloads.constant.js';
import { CUDA_ARCHIVE, speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { DEVICE_RECORD_PATH } from '../testing/speech-device.fixture.js';
import { type SpeechInstallKit, speechInstallOf } from '../testing/speech-install.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';


const MODEL_SHA = 'd'.repeat(64);
const ENCODER_SHA = 'f'.repeat(64);
const ARCHIVE_PART = '/data/speech/downloads/speech-tools-linux-x64.tar.gz.part';

describe('InstallSpeechToolsUseCase', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;
  let values: Partial<SettingValues>;
  let kit: SpeechInstallKit;

  /** What a download leaves behind: the part file with the checksum its content would have. */
  const serve = (sha: Record<string, string>) => {
    downloader.onDownload = (url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, sha[url] ?? '');
    };
  };

  const useCase = (catalog = speechCatalogOf()) => {
    kit = speechInstallOf({ files, downloader, runner, catalog, settings: new StubRuntimeSettings(() => values) });
    return kit.install;
  };

  const whisperRuns = () => runner.runs.filter(run => run.command.endsWith('whisper-cli'));
  const completeInstall = () => ['/data/models/ggml-small.bin', '/data/speech/bin/whisper-cli', '/data/speech/bin/ffmpeg'].forEach(path => files.present.add(path));
  /** Blocks every download until the run is cancelled; resolves once the first one started. */
  const holdDownloads = () => new Promise<void>((reached) => {
    downloader.onDownload = (_url, _path, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
      reached();
    });
  });

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    runner = new StubProcessRunner();
    values = { STT_MODEL: 'small' };
    runner.runResult = async (command, args) => {
      if (command === 'tar' && args[0] === '-xf' && args[3]!.includes('.unpack-')) {
        files.present.add('/data/speech/bin/whisper-cli');
        files.present.add('/data/speech/bin/ffmpeg');
        files.present.add(`${args[3]}/bin/libggml-cuda.so`);
      }
      return { exitCode: 0, output: '' };
    };
    serve({ [TOOLS_ARCHIVE.url]: TOOLS_ARCHIVE.sha256, [CUDA_ARCHIVE.url]: CUDA_ARCHIVE.sha256, [modelUrl('small')]: MODEL_SHA, [modelUrl('base')]: MODEL_SHA, [encoderUrl('small')]: ENCODER_SHA });
  });

  it('should install the tools and then the model, and end with the warm-up, reporting the progress of the whole setup', async () => {
    const install = useCase();
    const seen: unknown[] = [];
    kit.runs.onChange(() => seen.push(kit.runs.progress()));

    await expect(install.execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads.map(download => download.url)).toEqual([TOOLS_ARCHIVE.url, modelUrl('small')]);
    expect(files.renames.map(rename => rename.to)).toEqual(['/data/speech/bin', '/data/models/ggml-small.bin']);
    expect(files.removed).toContain(ARCHIVE_PART);
    expect(seen).toEqual([
      { part: 'tools', progress: 0 },
      { part: 'tools', progress: 0.38 },
      { part: 'tools', progress: 0.77 },
      { part: 'model', progress: 0.77 },
      { part: 'model', progress: 0.88 },
      { part: 'model', progress: 1 },
      { part: 'warmup', progress: 1 },
      undefined,
    ]);
    expect(whisperRuns()).toHaveLength(1);
    expect(whisperRuns()[0]!.args).toContain('/data/models/ggml-small.bin');
  });

  it('should share one run between callers and report a cancellation', async () => {
    const install = useCase();
    const reachedDownload = holdDownloads();

    const first = install.execute();
    const second = install.execute({ cuda: true });
    await reachedDownload;
    kit.runs.cancel();

    expect(second).toBe(first);
    await expect(first).resolves.toMatchObject({ ok: false, cancelled: true, reason: 'The setup was cancelled.' });
    expect(downloader.downloads).toHaveLength(1);
  });

  it('should install the encoder beside the model on Apple Silicon', async () => {
    completeInstall();

    await expect(useCase(speechCatalogOf({ encoder: true })).execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads.map(download => download.url)).toEqual([encoderUrl('small')]);
    expect(files.renames.map(rename => rename.to)).toEqual(['/data/models/ggml-small-encoder.mlmodelc']);
  });

  it('should only warm up when nothing is missing, and not again once the device is known', async () => {
    completeInstall();
    const install = useCase();

    await expect(install.execute()).resolves.toEqual({ ok: true });
    expect(downloader.downloads).toEqual([]);
    expect(whisperRuns()).toHaveLength(1);

    await expect(install.execute()).resolves.toEqual({ ok: true });
    expect(whisperRuns()).toHaveLength(1);
  });

  it('should download nothing, and say so, where there are no tools to download', async () => {
    const noTools = speechCatalogOf({ tools: undefined });

    await expect(useCase(noTools).execute()).resolves.toMatchObject({
      ok: false,
      cancelled: false,
      reason: 'Speech recognition is not offered for this system yet.',
    });
    expect(downloader.downloads).toEqual([]);
  });

  it('should count what the part files already hold toward the room the run needs', async () => {
    const install = useCase();
    files.free = 100 * 1024 * 1024 + 2000 + 300 - 1;

    const outcome = await install.execute();

    expect(outcome).toMatchObject({ ok: false, cancelled: false });
    expect((outcome as { reason: string }).reason).toMatch(/^There is not enough free disk space: about \d+ MB are needed\.$/);
    expect(downloader.downloads).toEqual([]);

    files.sizes.set('/data/models/ggml-small.bin.part', 200);
    files.sizes.set(ARCHIVE_PART, 900);
    await expect(install.execute()).resolves.toEqual({ ok: true });
  });

  it('should report a setup failure in its own words', async () => {
    serve({ [TOOLS_ARCHIVE.url]: TOOLS_ARCHIVE.sha256, [modelUrl('small')]: 'f'.repeat(64) });

    const outcome = await useCase().execute();

    expect(outcome).toMatchObject({ ok: false, cancelled: false, code: 'speech.checksumMismatch' });
    expect((outcome as { reason: string }).reason).toContain('did not match');
  });

  it('should start over with the model the settings name when it changed during the run', async () => {
    const install = useCase();
    const downloadOfSmall = downloader.onDownload!;
    downloader.onDownload = (url, partPath, signal) => {
      if (url === modelUrl('small')) {
        values = { STT_MODEL: 'base' };
      }
      return downloadOfSmall(url, partPath, signal);
    };

    await expect(install.execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads.map(download => download.url)).toEqual([TOOLS_ARCHIVE.url, modelUrl('small'), modelUrl('base')]);
    expect(files.renames.map(rename => rename.to)).toContain('/data/models/ggml-base.bin');
    expect(whisperRuns()).toHaveLength(2);
  });

  it('should wait for an exclusive task that is going before it starts', async () => {
    const install = useCase();
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const task = kit.runs.exclusively(() => gate);

    const run = install.execute();
    await Promise.resolve();
    expect(downloader.downloads).toEqual([]);
    finish();
    await task;

    await expect(run).resolves.toEqual({ ok: true });
    expect(downloader.downloads).toHaveLength(2);
  });

  describe('the NVIDIA GPU backend', () => {
    const offerCuda = async () => {
      kit.harness.lockedFiles.contents.set(DEVICE_RECORD_PATH, JSON.stringify({ fingerprint: 'x', device: { kind: 'cpu' }, nvidia: 'NVIDIA GeForce RTX 3060', unusableGpu: null }));
      await kit.harness.devices.load();
      files.present.add('/data/speech/bin');
    };

    it('should install it after the other parts when asked and offered, and run the warm-up', async () => {
      completeInstall();
      const install = useCase(speechCatalogOf({ cuda: CUDA_ARCHIVE }));
      await offerCuda();
      const unpack = runner.runResult;
      runner.runResult = async (command, args) => {
        if (args[0] === '-xf') {
          files.present.add('/data/speech/bin/libggml-cuda.so');
        }
        return unpack(command, args);
      };
      const seen: unknown[] = [];
      kit.runs.onChange(() => seen.push(kit.runs.progress()));

      await expect(install.execute({ cuda: true })).resolves.toEqual({ ok: true });

      expect(downloader.downloads.map(download => download.url)).toEqual([CUDA_ARCHIVE.url]);
      expect(seen).toContainEqual({ part: 'cuda', progress: 0 });
      expect(whisperRuns()).toHaveLength(1);
    });

    it('should not install it when it is not asked for', async () => {
      completeInstall();
      const install = useCase(speechCatalogOf({ cuda: CUDA_ARCHIVE }));
      await offerCuda();

      await expect(install.execute()).resolves.toEqual({ ok: true });

      expect(downloader.downloads).toEqual([]);
    });

    it('should not install it when it is not offered', async () => {
      completeInstall();
      const install = useCase(speechCatalogOf({ cuda: CUDA_ARCHIVE }));

      await expect(install.execute({ cuda: true })).resolves.toEqual({ ok: true });

      expect(downloader.downloads).toEqual([]);
    });

    it('should not install it where no archive is published', async () => {
      completeInstall();
      const install = useCase();
      await offerCuda();

      await expect(install.execute({ cuda: true })).resolves.toEqual({ ok: true });

      expect(downloader.downloads).toEqual([]);
    });
  });

  it('should fail visibly, with its stage, when speech recognition does not run after the setup', async () => {
    completeInstall();
    runner.runResult = async command => (command.endsWith('whisper-cli') ? { exitCode: 1, output: 'crash' } : { exitCode: 0, output: '' });

    await expect(useCase().execute()).resolves.toMatchObject({
      ok: false,
      cancelled: false,
      reason: 'Speech recognition was installed but did not run on this computer.',
      stage: 'warmup',
    });
  });

  it.each([new Error('EACCES'), 'broken'])('should report the unexpected failure %s in plain words', async (failure) => {
    downloader.onDownload = () => {
      throw failure;
    };

    await expect(useCase().execute()).resolves.toMatchObject({ ok: false, cancelled: false, reason: 'Speech recognition could not be installed.' });
  });
});
