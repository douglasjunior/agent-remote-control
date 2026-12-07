import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { speechCatalogOf, TOOLS_ARCHIVE } from '../testing/speech-catalog.fixture.js';
import { speechInstallOf } from '../testing/speech-install.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import type { SpeechArchiveService } from './speech-archive.service.js';


const ARCHIVE = '/data/speech/downloads/archive.tar.gz.part';
const UNPACKED = /^\/data\/speech\/\.unpack-[\w-]+$/;

describe('SpeechArchiveService', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;
  /** What `tar -tf` lists. */
  let listing: string;

  const archives = (platform: NodeJS.Platform = 'linux'): SpeechArchiveService =>
    speechInstallOf({ files, downloader, runner, catalog: speechCatalogOf({ platform }) }).archives;
  const unpack = (service = archives(), use: (directory: string) => Promise<void> = async () => undefined) =>
    service.unpackInto(ARCHIVE, '/data/speech', '.unpack', new AbortController().signal, use);

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    runner = new StubProcessRunner();
    listing = 'bin/\nbin/whisper-cli\nbin/ffmpeg\n';
    runner.runResult = async (_command, args) => ({ exitCode: 0, output: args[0] === '-tf' ? listing : '' });
  });

  it('should download an archive to its part file in the downloads folder', async () => {
    downloader.onDownload = (_url, partPath) => {
      files.sha256s.set(partPath, TOOLS_ARCHIVE.sha256);
    };
    const service = archives();

    await service.download(TOOLS_ARCHIVE, new AbortController().signal, () => undefined);

    expect(service.downloadPath(TOOLS_ARCHIVE)).toBe('/data/speech/downloads/speech-tools-linux-x64.tar.gz.part');
    expect(files.directories).toEqual(['/data/speech/downloads']);
    expect(downloader.downloads).toEqual([{ url: TOOLS_ARCHIVE.url, partPath: '/data/speech/downloads/speech-tools-linux-x64.tar.gz.part' }]);
  });

  describe('unpacking', () => {
    it('should list the archive, unpack it into a new folder, hand the folder over and then delete it with the archive', async () => {
      const handed: string[] = [];

      await unpack(archives(), async (directory) => {
        handed.push(directory);
      });

      expect(runner.runs.map(run => [run.command, ...run.args.slice(0, 3)])).toEqual([['tar', '-tf', ARCHIVE], ['tar', '-xf', ARCHIVE, '-C']]);
      expect(handed).toEqual([runner.runs[1]!.args[3]]);
      expect(handed[0]).toMatch(UNPACKED);
      expect(files.directories).toEqual(handed);
      expect(files.removed).toEqual([handed[0], ARCHIVE]);
    });

    it('should delete the folder and the archive when what uses the folder fails', async () => {
      await expect(unpack(archives(), () => Promise.reject(new Error('EBUSY')))).rejects.toThrow('EBUSY');

      expect(files.removed).toEqual([expect.stringMatching(UNPACKED), ARCHIVE]);
    });

    it('should fail when the archive cannot be listed or unpacked', async () => {
      runner.runResult = async () => ({ exitCode: 1, output: 'tar: bad archive' });
      await expect(unpack()).rejects.toThrow('The downloaded files could not be unpacked.');

      runner.runResult = async (_command, args) => ({ exitCode: args[0] === '-tf' ? 0 : 1, output: args[0] === '-tf' ? listing : 'tar: bad archive' });
      await expect(unpack()).rejects.toThrow('The downloaded files could not be unpacked.');
      expect(files.removed).toContain(ARCHIVE);
    });

    it.each(['/etc/passwd', '\\Windows\\evil.dll', 'C:\\Windows\\evil.dll', 'bin/../../evil', '..\\evil'])(
      'should reject an archive that lists %s before unpacking anything',
      async (entry) => {
        listing = `bin/whisper-cli\n${entry}\n`;

        await expect(unpack()).rejects.toThrow('outside its own folder');

        expect(runner.runs.filter(run => run.args[0] === '-xf')).toEqual([]);
      },
    );

    it('should unpack with the tar of System32 on Windows', async () => {
      await unpack(archives('win32'));

      expect(runner.runs.map(run => run.command)).toEqual(['C:\\Windows\\System32/tar.exe', 'C:\\Windows\\System32/tar.exe']);
    });
  });

  describe('replacing what is installed', () => {
    it('should move the new folder in where there was none', async () => {
      await archives().replace('/data/speech/.unpack-1/bin', '/data/speech/bin');

      expect(files.renames).toEqual([{ from: '/data/speech/.unpack-1/bin', to: '/data/speech/bin' }]);
    });

    it('should keep the old folder aside until the new one is in place, then delete it', async () => {
      files.present.add('/data/speech/bin');

      await archives().replace('/data/speech/.unpack-1/bin', '/data/speech/bin');

      expect(files.renames[0]).toEqual({ from: '/data/speech/bin', to: expect.stringMatching(/^\/data\/speech\/bin\.old-[\w-]+$/) });
      expect(files.renames[1]).toEqual({ from: '/data/speech/.unpack-1/bin', to: '/data/speech/bin' });
      expect(files.removed).toEqual([files.renames[0]!.to]);
    });

    it('should put the old folder back and fail when the new one cannot be moved in', async () => {
      files.present.add('/data/speech/bin');
      files.renameFailure = (from, to) => (from.includes('.unpack-') && to === '/data/speech/bin' ? new Error('EBUSY') : undefined);

      await expect(archives().replace('/data/speech/.unpack-1/bin', '/data/speech/bin')).rejects.toThrow('EBUSY');

      expect(files.renames).toHaveLength(2);
      expect(files.renames[1]).toEqual({ from: files.renames[0]!.to, to: '/data/speech/bin' });
      expect(files.present.has('/data/speech/bin')).toBe(true);
    });

    it('should fail without an old folder to restore when the first install cannot move in', async () => {
      files.renameFailure = () => new Error('EBUSY');

      await expect(archives().replace('/data/speech/.unpack-1/bin', '/data/speech/bin')).rejects.toThrow('EBUSY');

      expect(files.renames).toEqual([]);
    });
  });
});
