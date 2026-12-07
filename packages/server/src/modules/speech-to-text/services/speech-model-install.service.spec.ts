import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { modelUrl } from '../constants/speech-downloads.constant.js';
import { type SpeechInstallKit, speechInstallOf } from '../testing/speech-install.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';


describe('SpeechModelInstallService', () => {
  let files: StubSpeechFiles;
  let downloader: StubSpeechDownloader;
  let runner: StubProcessRunner;
  let kit: SpeechInstallKit;
  const signal = new AbortController().signal;

  beforeEach(() => {
    files = new StubSpeechFiles();
    downloader = new StubSpeechDownloader();
    downloader.onDownload = (_url, partPath) => {
      files.present.add(partPath);
      files.sha256s.set(partPath, 'd'.repeat(64));
    };
    runner = new StubProcessRunner();
    kit = speechInstallOf({ files, downloader, runner });
  });

  it('should download the model to its part file and rename it into place once it matches', async () => {
    await kit.model.install('base', signal, () => undefined);

    expect(kit.model.downloadPath('base')).toBe('/data/models/ggml-base.bin.part');
    expect(downloader.downloads).toEqual([{ url: modelUrl('base'), partPath: '/data/models/ggml-base.bin.part' }]);
    expect(files.renames).toEqual([{ from: '/data/models/ggml-base.bin.part', to: '/data/models/ggml-base.bin' }]);
  });
});
