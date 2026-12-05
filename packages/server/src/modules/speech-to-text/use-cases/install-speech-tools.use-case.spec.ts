import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubFileSystem } from '../../agent/testing/stub-file-system.port.js';
import { StubProcessRunner } from '../../agent/testing/stub-process-runner.port.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { encoderUrl, modelUrl } from '../constants/speech-downloads.constant.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';
import { speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import { InstallSpeechToolsUseCase } from './install-speech-tools.use-case.js';


const MODEL_SHA = 'b'.repeat(64);
const ENCODER_SHA = 'c'.repeat(64);
const ARCHIVE_PART = '/data/speech/downloads/speech-tools-linux-x64.tar.gz.part';
const UNPACKED = /^\/data\/speech\/\.unpack-[\w-]+$/;

describe('InstallSpeechToolsUseCase', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;

  /** What a download leaves behind: the part file with the checksum its content would have. */
  const serve = (sha: Record<string, string>) => {
    downloader.onDownload = (url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, sha[url] ?? '');
    };
  };

  const useCase = (catalog = speechCatalogOf()) => {
    const parts = new SpeechPartsService(files, new StubFileSystem(), new StubRuntimeSettings({ STT_MODEL: 'small' }), dataDirectoryAt('/data'), catalog);
    return new InstallSpeechToolsUseCase(parts, catalog, new SpeechToolsLockService(runner, catalog), downloader, files, new StubFileSystem(), runner);
  };

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    downloader.checksums = { [modelUrl('small')]: MODEL_SHA, [encoderUrl('small')]: ENCODER_SHA };
    runner = new StubProcessRunner();
    runner.runResult = async (command, args) => {
      if (command === 'tar' && args[3]!.includes('.unpack-')) {
        files.present.add('/data/speech/bin/whisper-cli');
        files.present.add('/data/speech/bin/ffmpeg');
      }
      return { exitCode: 0, output: '' };
    };
    serve({ [TOOLS_ARCHIVE.url]: TOOLS_ARCHIVE.sha256, [modelUrl('small')]: MODEL_SHA, [encoderUrl('small')]: ENCODER_SHA });
  });

  it('should download the tools and the model, verify them and move them into place, reporting the progress of the whole setup', async () => {
    const install = useCase();
    const seen: unknown[] = [];
    install.onChange(() => seen.push(install.progress()));

    await expect(install.execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads.map(download => download.url)).toEqual([TOOLS_ARCHIVE.url, modelUrl('small')]);
    expect(runner.runs[0]!.command).toBe('tar');
    expect(runner.runs[0]!.args.slice(0, 3)).toEqual(['-xf', ARCHIVE_PART, '-C']);
    expect(runner.runs[0]!.args[3]).toMatch(UNPACKED);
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
      undefined,
    ]);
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
    files.present.add('/data/models/ggml-small.bin');
    files.present.add('/data/speech/bin/whisper-cli');
    files.present.add('/data/speech/bin/ffmpeg');

    await expect(useCase(speechCatalogOf({ encoder: true })).execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads.map(download => download.url)).toEqual([encoderUrl('small')]);
    expect(runner.runs[0]!.args[1]).toBe('/data/models/ggml-small-encoder.mlmodelc.zip.part');
    expect(runner.runs[0]!.args[3]).toMatch(/^\/data\/models\/\.encoder-[\w-]+$/);
    expect(files.renames).toHaveLength(1);
    expect(files.renames[0]!.from).toMatch(/^\/data\/models\/\.encoder-[\w-]+\/ggml-small-encoder\.mlmodelc$/);
    expect(files.renames[0]!.to).toBe('/data/models/ggml-small-encoder.mlmodelc');
  });

  it('should do nothing when nothing is missing', async () => {
    files.present.add('/data/models/ggml-small.bin');
    files.present.add('/data/speech/bin/whisper-cli');
    files.present.add('/data/speech/bin/ffmpeg');

    await expect(useCase().execute()).resolves.toEqual({ ok: true });

    expect(downloader.downloads).toEqual([]);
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

  it('should stop before downloading when the disk is too small', async () => {
    files.free = 1_000;

    const outcome = await useCase().execute();

    expect(outcome).toMatchObject({ ok: false, cancelled: false });
    expect((outcome as { reason: string }).reason).toMatch(/^There is not enough free disk space: about \d+ MB are needed\.$/);
    expect(downloader.downloads).toEqual([]);
  });

  it('should discard a file whose checksum does not match, and fail without using it', async () => {
    serve({ [TOOLS_ARCHIVE.url]: TOOLS_ARCHIVE.sha256, [modelUrl('small')]: 'f'.repeat(64) });

    const outcome = await useCase().execute();

    expect(outcome).toMatchObject({ ok: false, cancelled: false });
    expect((outcome as { reason: string }).reason).toContain('did not match');
    expect(files.removed).toContain('/data/models/ggml-small.bin.part');
    expect(files.present.has('/data/models/ggml-small.bin')).toBe(false);
  });

  it('should fail when the archive cannot be unpacked or does not hold the tools', async () => {
    runner.runResult = async () => ({ exitCode: 1, output: 'tar: bad archive' });
    await expect(useCase().execute()).resolves.toMatchObject({ ok: false, reason: 'The downloaded files could not be unpacked.' });

    runner.runResult = async () => ({ exitCode: 0, output: '' });
    await expect(useCase().execute()).resolves.toMatchObject({ ok: false, reason: 'The downloaded speech tools were incomplete. Try again.' });
  });

  it('should wait out a whisper-cli.exe that runs on Windows before replacing the tools', async () => {
    runner.runResult = async () => ({ exitCode: 0, output: 'whisper-cli.exe 1 Console' });

    const outcome = await useCase(speechCatalogOf({ platform: 'win32' })).execute();

    expect(outcome).toMatchObject({ ok: false, reason: 'Speech recognition is transcribing right now. Try again in a moment.' });
    expect(files.renames).toEqual([]);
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
