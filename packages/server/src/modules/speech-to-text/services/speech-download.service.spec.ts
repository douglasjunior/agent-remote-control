import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';

import { SpeechDownloadService } from './speech-download.service.js';


const URL = 'https://example.test/ggml-small.bin';
const PART = '/data/models/ggml-small.bin.part';
const SHA = 'd'.repeat(64);

describe('SpeechDownloadService', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let downloads: SpeechDownloadService;

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    downloader.onDownload = (_url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, SHA);
    };
    downloads = new SpeechDownloadService(downloader, files);
  });

  it('should download to the part file, report the fraction received and keep a file whose checksum matches', async () => {
    const fractions: number[] = [];

    await downloads.fetchVerified(URL, SHA, PART, new AbortController().signal, fraction => fractions.push(fraction));

    expect(downloader.downloads).toEqual([{ url: URL, partPath: PART }]);
    expect(fractions).toEqual([0.5, 1]);
    expect(files.present.has(PART)).toBe(true);
  });

  it('should report no progress while the size is unknown', async () => {
    const fractions: number[] = [];
    downloads = new SpeechDownloadService({ download: async (_url, _path, { onProgress }) => onProgress(5, 0) }, files);

    await expect(downloads.fetchVerified(URL, '', PART, new AbortController().signal, fraction => fractions.push(fraction))).resolves.toBeUndefined();

    expect(fractions).toEqual([0]);
  });

  it('should delete a file whose checksum does not match, and fail', async () => {
    await expect(downloads.fetchVerified(URL, 'f'.repeat(64), PART, new AbortController().signal, () => undefined)).rejects.toThrow('did not match');

    expect(files.removed).toEqual([PART]);
    expect(files.present.has(PART)).toBe(false);
  });
});
