import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { speechInstallOf } from '../testing/speech-install.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import type { SpeechToolsInstallService } from './speech-tools-install.service.js';


const ARCHIVE_PART = '/data/speech/downloads/speech-tools-linux-x64.tar.gz.part';

describe('SpeechToolsInstallService', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;
  /** Files the extraction of the archive leaves in `bin/`. */
  let extracted: string[];

  const tools = (platform: NodeJS.Platform = 'linux'): SpeechToolsInstallService =>
    speechInstallOf({ files, downloader, runner, catalog: speechCatalogOf({ platform }) }).tools;
  const install = (service = tools()) => service.install('small', new AbortController().signal, () => undefined);

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    downloader.onDownload = (_url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, TOOLS_ARCHIVE.sha256);
    };
    runner = new StubProcessRunner();
    extracted = ['/data/speech/bin/whisper-cli', '/data/speech/bin/ffmpeg'];
    runner.runResult = async (_command, args) => {
      if (args[0] === '-xf') {
        extracted.forEach(path => files.present.add(path));
      }
      return { exitCode: 0, output: '' };
    };
  });

  it('should download the archive of this system and swap its bin folder in', async () => {
    const service = tools();

    await install(service);

    expect(service.downloadPath()).toBe(ARCHIVE_PART);
    expect(downloader.downloads).toEqual([{ url: TOOLS_ARCHIVE.url, partPath: ARCHIVE_PART }]);
    expect(files.renames).toEqual([{ from: expect.stringMatching(/^\/data\/speech\/\.unpack-[\w-]+\/bin$/), to: '/data/speech/bin' }]);
    expect(files.removed).toContain(ARCHIVE_PART);
  });

  it.each([['whisper-cli'], ['ffmpeg']])('should fail when the archive did not bring %s', async (missing) => {
    extracted = extracted.filter(path => !path.endsWith(missing));

    await expect(install()).rejects.toThrow('The downloaded speech tools were incomplete. Try again.');
  });

  it.each(['whisper-cli.exe', 'ffmpeg.exe'])('should stop on Windows while %s runs, before anything is replaced', async (image) => {
    runner.runResult = async (command, args) => (
      command === 'tasklist' ? { exitCode: 0, output: args[1]!.includes(image) ? `${image} 1 Console` : '' } : { exitCode: 0, output: '' }
    );

    await expect(install(tools('win32'))).rejects.toThrow('Speech recognition is transcribing right now. Try again in a moment.');

    expect(files.renames).toEqual([]);
  });

  it('should check again on Windows right before the swap, after the unpack', async () => {
    let unpacked = false;
    runner.runResult = async (command, args) => {
      if (args[0] === '-xf') {
        unpacked = true;
      }
      return { exitCode: 0, output: command === 'tasklist' && unpacked && args[1]!.includes('ffmpeg') ? 'ffmpeg.exe 1 Console' : '' };
    };

    await expect(install(tools('win32'))).rejects.toThrow('transcribing right now');

    expect(files.renames).toEqual([]);
    expect(files.removed).toContain('/data/speech/downloads/speech-tools-linux-x64.tar.gz.part');
  });
});
