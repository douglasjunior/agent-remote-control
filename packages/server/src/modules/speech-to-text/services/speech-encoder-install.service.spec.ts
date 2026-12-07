import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { encoderUrl } from '../constants/speech-downloads.constant.js';
import { speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { type SpeechInstallKit, speechInstallOf } from '../testing/speech-install.fixture.js';
import { StubSpeechDownloader } from '../testing/stub-speech-downloader.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';


describe('SpeechEncoderInstallService', () => {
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
      files.sha256s.set(partPath, 'f'.repeat(64));
    };
    runner = new StubProcessRunner();
    kit = speechInstallOf({ files, downloader, runner, catalog: speechCatalogOf({ encoder: true }) });
  });

  it('should unpack the encoder beside the model and swap it in', async () => {
    await kit.encoder.install('base', signal, () => undefined);

    const archive = '/data/models/ggml-base-encoder.mlmodelc.zip.part';
    expect(kit.encoder.downloadPath('base')).toBe(archive);
    expect(downloader.downloads).toEqual([{ url: encoderUrl('base'), partPath: archive }]);
    expect(runner.runs.map(run => run.args.slice(0, 2))).toEqual([['-tf', archive], ['-xf', archive]]);
    expect(runner.runs[1]!.args[3]).toMatch(/^\/data\/models\/\.encoder-[\w-]+$/);
    expect(files.renames).toEqual([{ from: `${runner.runs[1]!.args[3]}/ggml-base-encoder.mlmodelc`, to: '/data/models/ggml-base-encoder.mlmodelc' }]);
    expect(files.removed).toContain(archive);
  });
});
