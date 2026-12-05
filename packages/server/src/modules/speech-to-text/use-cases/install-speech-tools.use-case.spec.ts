import type { SettingValues } from '@agent-remote-control/protocol/settings';
import { beforeEach, describe, expect, it } from '@rstest/core';
import { basename } from 'node:path';


import { StubFileSystem } from '../../agent/testing/stub-file-system.port.js';
import { StubProcessRunner } from '../../agent/testing/stub-process-runner.port.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { encoderUrl, modelUrl } from '../constants/speech-downloads.constant.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';
import { CUDA_ARCHIVE, speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { DEVICE_RECORD_PATH, type SpeechDeviceHarness, speechDevicesOf } from '../testing/speech-device.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import { InstallSpeechToolsUseCase } from './install-speech-tools.use-case.js';
import { WarmUpSpeechUseCase } from './warm-up-speech.use-case.js';


const MODEL_SHA = 'd'.repeat(64);
const ENCODER_SHA = 'f'.repeat(64);
const ARCHIVE_PART = '/data/speech/downloads/speech-tools-linux-x64.tar.gz.part';
const UNPACKED = /^\/data\/speech\/\.unpack-[\w-]+$/;
const MB = 1024 * 1024;

describe('InstallSpeechToolsUseCase', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;
  let values: Partial<SettingValues>;
  let harness: SpeechDeviceHarness;
  /** What `tar -tf` lists. */
  let listing: string;
  /** Files the extraction of an archive leaves in `bin/`. */
  let extracted: string[];
  /** Files of `bin/` inside the temporary folder the extraction fills. */
  let unpacked: string[];

  /** What a download leaves behind: the part file with the checksum its content would have. */
  const serve = (sha: Record<string, string>) => {
    downloader.onDownload = (url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, sha[url] ?? '');
    };
  };

  const useCase = (catalog = speechCatalogOf()) => {
    const settings = new StubRuntimeSettings(() => values);
    const fileSystem = new StubFileSystem();
    harness = speechDevicesOf({ catalog, files, runner, settings });
    const parts = new SpeechPartsService(files, fileSystem, settings, dataDirectoryAt('/data'), catalog);
    const warmUp = new WarmUpSpeechUseCase(parts, harness.devices, settings, files, fileSystem, runner);
    return new InstallSpeechToolsUseCase(
      parts,
      catalog,
      new SpeechToolsLockService(runner, catalog),
      harness.devices,
      warmUp,
      downloader,
      files,
      fileSystem,
      runner,
      serverEnvironmentOf(3000),
    );
  };

  const whisperRuns = () => runner.runs.filter(run => run.command.endsWith('whisper-cli'));
  const completeInstall = () => ['/data/models/ggml-small.bin', '/data/speech/bin/whisper-cli', '/data/speech/bin/ffmpeg'].forEach(path => files.present.add(path));

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    runner = new StubProcessRunner();
    values = { STT_MODEL: 'small' };
    listing = 'bin/\nbin/whisper-cli\nbin/ffmpeg\n';
    extracted = ['/data/speech/bin/whisper-cli', '/data/speech/bin/ffmpeg'];
    unpacked = [];
    runner.runResult = async (command, args) => {
      if (command.endsWith('tar') || command.endsWith('tar.exe')) {
        if (args[0] === '-tf') {
          return { exitCode: 0, output: listing };
        }
        if (args[3]!.includes('.unpack-')) {
          extracted.forEach(path => files.present.add(path));
          unpacked.forEach(name => files.present.add(`${args[3]}/bin/${name}`));
        }
      }
      return { exitCode: 0, output: '' };
    };
    serve({ [TOOLS_ARCHIVE.url]: TOOLS_ARCHIVE.sha256, [CUDA_ARCHIVE.url]: CUDA_ARCHIVE.sha256, [modelUrl('small')]: MODEL_SHA, [modelUrl('base')]: MODEL_SHA, [encoderUrl('small')]: ENCODER_SHA });
  });

  it('should download the tools and the model, verify them, move them into place and end with the warm-up, reporting the progress of the whole setup', async () => {
    const install = useCase();
    const seen: unknown[] = [];
    install.onChange(() => seen.push(install.progress()));

    await expect(install.execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads.map(download => download.url)).toEqual([TOOLS_ARCHIVE.url, modelUrl('small')]);
    expect(runner.runs[0]!.args).toEqual(['-tf', ARCHIVE_PART]);
    expect(runner.runs[1]!.command).toBe('tar');
    expect(runner.runs[1]!.args.slice(0, 3)).toEqual(['-xf', ARCHIVE_PART, '-C']);
    expect(runner.runs[1]!.args[3]).toMatch(UNPACKED);
    expect(files.renames.map(rename => rename.to)).toEqual(['/data/speech/bin', '/data/models/ggml-small.bin']);
    expect(files.renames[0]!.from).toMatch(/^\/data\/speech\/\.unpack-[\w-]+\/bin$/);
    expect(files.renames[1]!.from).toBe('/data/models/ggml-small.bin.part');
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
    expect(install.progress()).toBeUndefined();
  });

  it('should share one run between callers and let a cancellation stop it', async () => {
    const install = useCase();
    let reachDownload!: () => void;
    const reachedDownload = new Promise<void>((resolve) => {
      reachDownload = resolve;
    });
    downloader.onDownload = (_url, _path, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
      reachDownload();
    });

    const first = install.execute();
    const second = install.execute();
    await reachedDownload;
    install.cancel();

    expect(second).toBe(first);
    await expect(first).resolves.toEqual({ ok: false, cancelled: true, reason: 'The setup was cancelled.' });
    expect(downloader.downloads).toHaveLength(1);
    await expect(install.whenIdle()).resolves.toBeUndefined();
    install.cancel();
  });

  it('should install the encoder beside the model on Apple Silicon', async () => {
    completeInstall();

    await expect(useCase(speechCatalogOf({ encoder: true })).execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads.map(download => download.url)).toEqual([encoderUrl('small')]);
    expect(runner.runs[0]!.args[1]).toBe('/data/models/ggml-small-encoder.mlmodelc.zip.part');
    expect(runner.runs[1]!.args[3]).toMatch(/^\/data\/models\/\.encoder-[\w-]+$/);
    expect(files.renames).toHaveLength(1);
    expect(files.renames[0]!.from).toMatch(/^\/data\/models\/\.encoder-[\w-]+\/ggml-small-encoder\.mlmodelc$/);
    expect(files.renames[0]!.to).toBe('/data/models/ggml-small-encoder.mlmodelc');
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

  it('should install the model where there are no tools to download, and say so when that is all that is missing', async () => {
    const noTools = speechCatalogOf({ tools: undefined });

    await expect(useCase(noTools).execute()).resolves.toEqual({ ok: true });
    expect(downloader.downloads.map(download => download.url)).toEqual([modelUrl('small')]);

    await expect(useCase(noTools).execute()).resolves.toEqual({
      ok: false,
      cancelled: false,
      reason: 'Speech recognition is not offered for this system yet.',
    });
  });

  describe('disk space', () => {
    it('should stop before downloading when the disk is too small', async () => {
      files.free = 1_000;

      const outcome = await useCase().execute();

      expect(outcome).toMatchObject({ ok: false, cancelled: false });
      expect((outcome as { reason: string }).reason).toMatch(/^There is not enough free disk space: about \d+ MB are needed\.$/);
      expect(downloader.downloads).toEqual([]);
    });

    it('should check the speech folder and the models folder on their own volumes', async () => {
      files.volumes.set('/data/models', '2');
      files.frees.set('/data/models', 1_000);

      const outcome = await useCase().execute();

      expect(outcome).toMatchObject({ ok: false, cancelled: false });
      expect(downloader.downloads).toEqual([]);

      files.frees.set('/data/models', Number.MAX_SAFE_INTEGER);
      files.frees.set('/data/speech', 1_000);
      await expect(useCase().execute()).resolves.toMatchObject({ ok: false, cancelled: false });
    });

    it('should add up the parts that share a volume and leave out what the part files already hold', async () => {
      const install = useCase();
      files.free = 100 * MB + 2000 + 300 - 1;

      await expect(install.execute()).resolves.toMatchObject({ ok: false, cancelled: false });

      files.sizes.set('/data/models/ggml-small.bin.part', 200);
      files.sizes.set(ARCHIVE_PART, 900);
      await expect(install.execute()).resolves.toEqual({ ok: true });
    });
  });

  it('should discard a file whose checksum does not match, and fail without using it', async () => {
    serve({ [TOOLS_ARCHIVE.url]: TOOLS_ARCHIVE.sha256, [modelUrl('small')]: 'f'.repeat(64) });

    const outcome = await useCase().execute();

    expect(outcome).toMatchObject({ ok: false, cancelled: false });
    expect((outcome as { reason: string }).reason).toContain('did not match');
    expect(files.removed).toContain('/data/models/ggml-small.bin.part');
    expect(files.present.has('/data/models/ggml-small.bin')).toBe(false);
  });

  describe('unpacking', () => {
    it('should fail when the archive cannot be listed, unpacked or does not hold the tools', async () => {
      const unpackable = runner.runResult;
      runner.runResult = async () => ({ exitCode: 1, output: 'tar: bad archive' });
      await expect(useCase().execute()).resolves.toMatchObject({ ok: false, reason: 'The downloaded files could not be unpacked.' });

      runner.runResult = async (command, args) => (args[0] === '-tf' ? unpackable(command, args) : { exitCode: 1, output: 'tar: bad archive' });
      await expect(useCase().execute()).resolves.toMatchObject({ ok: false, reason: 'The downloaded files could not be unpacked.' });

      extracted = [];
      runner.runResult = unpackable;
      await expect(useCase().execute()).resolves.toMatchObject({ ok: false, reason: 'The downloaded speech tools were incomplete. Try again.' });
    });

    it.each(['/etc/passwd', '\\Windows\\evil.dll', 'C:\\Windows\\evil.dll', 'bin/../../evil', '..\\evil'])(
      'should reject an archive that lists %s before unpacking anything',
      async (entry) => {
        listing = `bin/whisper-cli\n${entry}\n`;

        const outcome = await useCase().execute();

        expect(outcome).toMatchObject({ ok: false, cancelled: false });
        expect((outcome as { reason: string }).reason).toContain('outside its own folder');
        expect(runner.runs.filter(run => run.args[0] === '-xf')).toEqual([]);
        expect(files.renames).toEqual([]);
      },
    );

    it('should unpack with the tar of System32 on Windows, and wait out a running whisper-cli.exe or ffmpeg.exe', async () => {
      const win32 = speechCatalogOf({ platform: 'win32' });
      await useCase(win32).execute();
      expect(runner.runs.find(run => run.args[0] === '-tf')!.command).toBe('C:\\Windows\\System32/tar.exe');

      const unpackable = runner.runResult;
      for (const image of ['whisper-cli.exe', 'ffmpeg.exe']) {
        files = new StubSpeechFiles();
        serve({ [TOOLS_ARCHIVE.url]: TOOLS_ARCHIVE.sha256, [modelUrl('small')]: MODEL_SHA });
        runner.runResult = async (command, args) => (
          command === 'tasklist' ? { exitCode: 0, output: args[1]!.includes(image) ? `${image} 1 Console` : '' } : unpackable(command, args)
        );

        const outcome = await useCase(win32).execute();

        expect(outcome).toMatchObject({ ok: false, reason: 'Speech recognition is transcribing right now. Try again in a moment.' });
        expect(files.renames).toEqual([]);
      }
    });
  });

  describe('replacing what is installed', () => {
    it('should keep the old bin folder aside until the new one is in place, then delete it', async () => {
      files.present.add('/data/speech/bin');
      files.present.add('/data/models/ggml-small.bin');

      await expect(useCase().execute()).resolves.toEqual({ ok: true });

      expect(files.renames[0]).toEqual({ from: '/data/speech/bin', to: expect.stringMatching(/^\/data\/speech\/bin\.old-[\w-]+$/) });
      expect(files.renames[1]!.to).toBe('/data/speech/bin');
      expect(files.removed).toContain(files.renames[0]!.to);
    });

    it('should put the old folder back and fail when the new one cannot be moved in', async () => {
      files.present.add('/data/speech/bin');
      files.renameFailure = (from, to) => (from.includes('.unpack-') && to === '/data/speech/bin' ? new Error('EBUSY') : undefined);

      await expect(useCase().execute()).resolves.toEqual({ ok: false, cancelled: false, reason: 'Speech recognition could not be installed.' });

      expect(files.renames).toHaveLength(2);
      expect(files.renames[1]).toEqual({ from: files.renames[0]!.to, to: '/data/speech/bin' });
      expect(files.present.has('/data/speech/bin')).toBe(true);
    });

    it('should fail without an old folder to restore when the first install cannot move in', async () => {
      files.renameFailure = (from, to) => (from.includes('.unpack-') && to === '/data/speech/bin' ? new Error('EBUSY') : undefined);

      await expect(useCase().execute()).resolves.toMatchObject({ ok: false });

      expect(files.renames).toEqual([]);
    });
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

  describe('exclusive tasks', () => {
    it('should hold back a setup requested while a task runs until the task ends', async () => {
      const install = useCase();
      const order: string[] = [];
      let finish!: () => void;
      const gate = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const task = install.exclusively(async () => {
        await gate;
        order.push('task done');
      });

      const run = install.execute();
      await Promise.resolve();
      expect(downloader.downloads).toEqual([]);
      downloader.onDownload = (url, partPath) => {
        order.push('download');
        files.present.add(partPath);
        files.sha256s.set(partPath, url === TOOLS_ARCHIVE.url ? TOOLS_ARCHIVE.sha256 : MODEL_SHA);
      };
      finish();
      await task;
      await expect(run).resolves.toEqual({ ok: true });

      expect(order).toEqual(['task done', 'download', 'download']);
    });

    it('should cancel a run that is going, wait for it and then do the task', async () => {
      const install = useCase();
      let reachDownload!: () => void;
      const reachedDownload = new Promise<void>((resolve) => {
        reachDownload = resolve;
      });
      downloader.onDownload = (_url, _path, signal) => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
        reachDownload();
      });
      const run = install.execute();
      await reachedDownload;

      await expect(install.exclusively(async () => install.progress())).resolves.toBeUndefined();

      await expect(run).resolves.toMatchObject({ cancelled: true });
    });

    it('should reject only the caller of a task that fails, and go on with the next one', async () => {
      const install = useCase();

      await expect(install.exclusively(() => Promise.reject(new Error('disk')))).rejects.toThrow('disk');
      await expect(install.exclusively(async () => 'next')).resolves.toBe('next');
    });
  });

  describe('the NVIDIA GPU backend', () => {
    const offer = async (install: InstallSpeechToolsUseCase, brings = ['/data/speech/bin/libggml-cuda.so'], inArchive = brings.map(path => basename(path))) => {
      harness.lockedFiles.contents.set(DEVICE_RECORD_PATH, JSON.stringify({ fingerprint: 'x', device: { kind: 'cpu' }, nvidia: 'NVIDIA GeForce RTX 3060', unusableGpu: null }));
      await harness.devices.load();
      files.present.add('/data/speech/bin');
      extracted = brings;
      unpacked = inArchive;
      return install.execute({ cuda: true });
    };

    it('should download the CUDA archive, move its files beside the others and run the warm-up', async () => {
      completeInstall();
      const install = useCase(speechCatalogOf({ cuda: CUDA_ARCHIVE }));
      const seen: unknown[] = [];
      install.onChange(() => seen.push(install.progress()));

      await expect(offer(install)).resolves.toEqual({ ok: true });

      expect(downloader.downloads.map(download => download.url)).toEqual([CUDA_ARCHIVE.url]);
      expect(files.moves).toEqual([
        { from: expect.stringMatching(/^\/data\/speech\/\.unpack-[\w-]+\/bin$/), to: '/data/speech/bin' },
        { from: expect.stringMatching(/^\/data\/speech\/\.unpack-[\w-]+\/backend$/), to: '/data/speech/bin' },
      ]);
      expect(files.renames[0]!.to).toMatch(/\/backend\/libggml-cuda\.so$/);
      expect(seen).toContainEqual({ part: 'cuda', progress: 0 });
      expect(whisperRuns()).toHaveLength(1);
    });

    it('should fail when the archive did not bring the backend', async () => {
      completeInstall();
      const install = useCase(speechCatalogOf({ cuda: CUDA_ARCHIVE }));

      await expect(offer(install, [])).resolves.toEqual({
        ok: false,
        cancelled: false,
        reason: 'The downloaded NVIDIA GPU files were incomplete. Try again.',
      });
    });

    it('should fail when the backend file is not in place after the move', async () => {
      completeInstall();
      const install = useCase(speechCatalogOf({ cuda: CUDA_ARCHIVE }));

      await expect(offer(install, [], ['libggml-cuda.so'])).resolves.toMatchObject({
        ok: false,
        reason: 'The downloaded NVIDIA GPU files were incomplete. Try again.',
      });
      expect(files.moves).toHaveLength(2);
    });

    it('should not install it when it is not offered', async () => {
      completeInstall();
      const install = useCase(speechCatalogOf({ cuda: CUDA_ARCHIVE }));

      await expect(install.execute({ cuda: true })).resolves.toEqual({ ok: true });

      expect(downloader.downloads).toEqual([]);
    });
  });

  describe('the warm-up', () => {
    it('should fail visibly, with its stage, when speech recognition does not run', async () => {
      completeInstall();
      const unpackable = runner.runResult;
      runner.runResult = async (command, args) => (command.endsWith('whisper-cli') ? { exitCode: 1, output: 'crash' } : unpackable(command, args));

      await expect(useCase().execute()).resolves.toEqual({
        ok: false,
        cancelled: false,
        reason: 'Speech recognition was installed but did not run on this computer.',
        stage: 'warmup',
      });
    });
  });

  it('should wait for the old files to be gone before an install that follows a removal', async () => {
    completeInstall();
    const install = useCase();

    await expect(install.exclusively(async () => 'removed')).resolves.toBe('removed');
    await expect(install.execute()).resolves.toEqual({ ok: true });
  });

  it('should report an unexpected failure in plain words', async () => {
    downloader.onDownload = () => {
      throw new Error('EACCES');
    };

    await expect(useCase().execute()).resolves.toEqual({ ok: false, cancelled: false, reason: 'Speech recognition could not be installed.' });
  });

  it('should report a failure that is not an Error in plain words', async () => {
    downloader.onDownload = () => {
      throw 'broken';
    };

    await expect(useCase().execute()).resolves.toEqual({ ok: false, cancelled: false, reason: 'Speech recognition could not be installed.' });
  });

  it('should stop telling a listener that unsubscribed', async () => {
    const install = useCase();
    const calls: number[] = [];
    install.onChange(() => calls.push(1))();

    await install.execute();

    expect(calls).toEqual([]);
  });
});
