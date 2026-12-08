import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { CUDA_ARCHIVE, speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { speechInstallOf } from '../testing/speech-install.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import type { SpeechCudaInstallService } from './speech-cuda-install.service.js';


const ARCHIVE_PART = '/data/speech/downloads/speech-tools-cuda-linux-x64.tar.gz.part';
const BACKEND = '/data/speech/bin/libggml-cuda.so';

describe('SpeechCudaInstallService', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;
  /** Whether the archive holds the backend file in its `bin/`. */
  let archived: boolean;
  /** Whether the backend file is in `DATA_DIR/speech/bin` once the files moved. */
  let moved: boolean;

  const cuda = (platform: NodeJS.Platform = 'linux'): SpeechCudaInstallService =>
    speechInstallOf({ files, downloader, runner, catalog: speechCatalogOf({ platform, cuda: CUDA_ARCHIVE }) }).cuda;
  const install = (service = cuda()) => service.install('small', new AbortController().signal, () => undefined);

  beforeEach(() => {
    files = new StubSpeechFiles();
    files.present.add('/data/speech/bin');
    downloader = new StubSpeechDownloader();
    downloader.onDownload = (_url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, CUDA_ARCHIVE.sha256);
    };
    runner = new StubProcessRunner();
    archived = true;
    moved = true;
    runner.runResult = async (_command, args) => {
      if (args[0] === '-xf' && archived) {
        files.present.add(`${args[3]}/bin/libggml-cuda.so`);
      }
      return { exitCode: 0, output: '' };
    };
    const moveContents = files.moveContents.bind(files);
    files.moveContents = async (from, to) => {
      await moveContents(from, to);
      if (moved && from.endsWith('/backend')) {
        files.present.add(BACKEND);
      }
    };
  });

  it('should move the files of the archive beside the others, the backend last', async () => {
    const service = cuda();

    await install(service);

    expect(service.downloadPath()).toBe(ARCHIVE_PART);
    expect(downloader.downloads).toEqual([{ url: CUDA_ARCHIVE.url, partPath: ARCHIVE_PART }]);
    expect(files.renames).toEqual([
      {
        from: expect.stringMatching(/^\/data\/speech\/\.unpack-[\w-]+\/bin\/libggml-cuda\.so$/),
        to: expect.stringMatching(/^\/data\/speech\/\.unpack-[\w-]+\/backend\/libggml-cuda\.so$/),
      },
    ]);
    expect(files.moves).toEqual([
      { from: expect.stringMatching(/^\/data\/speech\/\.unpack-[\w-]+\/bin$/), to: '/data/speech/bin' },
      { from: expect.stringMatching(/^\/data\/speech\/\.unpack-[\w-]+\/backend$/), to: '/data/speech/bin' },
    ]);
    expect(files.removed).toContain(ARCHIVE_PART);
  });

  it('should fail when the archive did not bring the backend', async () => {
    archived = false;

    await expect(install()).rejects.toThrow('The downloaded NVIDIA GPU files were incomplete. Try again.');

    expect(files.moves).toEqual([]);
  });

  it('should fail when the backend file is not in place after the move', async () => {
    moved = false;

    await expect(install()).rejects.toThrow('The downloaded NVIDIA GPU files were incomplete. Try again.');

    expect(files.moves).toHaveLength(2);
  });

  it('should stop on Windows while whisper-cli.exe runs, before anything is moved', async () => {
    runner.runResult = async (command, args) => ({ exitCode: 0, output: command === 'tasklist' && args[1]!.includes('whisper-cli') ? 'whisper-cli.exe 1 Console' : '' });

    await expect(install(cuda('win32'))).rejects.toThrow('transcribing right now');

    expect(files.moves).toEqual([]);
  });
});
