import { beforeEach, describe, expect, it } from '@rstest/core';

import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { DEVICE_RECORD_PATH, type SpeechDeviceHarness, speechDevicesOf } from '../testing/speech-device.fixture.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';
import { WHISPER_OUTPUT_COREML, WHISPER_OUTPUT_CPU, WHISPER_OUTPUT_VULKAN } from '../testing/whisper-output.fixture.js';

import { WarmUpSpeechUseCase } from './warm-up-speech.use-case.js';


describe('WarmUpSpeechUseCase', () => {
  let harness: SpeechDeviceHarness;
  let runner: StubProcessRunner;
  let files: StubSpeechFiles;
  /** What each whisper-cli run answers, in order; the last answer repeats. */
  let answers: { exitCode: number; output: string }[];
  let settings: StubRuntimeSettings;

  const whisperRuns = () => runner.runs.filter(run => run.command === '/data/speech/bin/whisper-cli');

  const warmUp = () => {
    const parts = new SpeechPartsService(files, new StubFileSystem(), settings, dataDirectoryAt('/data'), speechCatalogOf());
    harness = speechDevicesOf({ files, runner, settings });
    return new WarmUpSpeechUseCase(parts, harness.devices, settings, files, new StubFileSystem(), runner);
  };

  beforeEach(() => {
    files = new StubSpeechFiles();
    files.present.add('/data/speech/bin/whisper-cli');
    runner = new StubProcessRunner();
    settings = new StubRuntimeSettings({ STT_MODEL: 'small', STT_THREADS: 2 });
    answers = [{ exitCode: 0, output: WHISPER_OUTPUT_COREML }];
    runner.runResult = async (command) => {
      if (command !== '/data/speech/bin/whisper-cli') {
        return { exitCode: 1, output: '' };
      }
      const index = Math.min(whisperRuns().length - 1, answers.length - 1);
      return answers[index]!;
    };
  });

  it('should transcribe a second of silence and record the device the output shows', async () => {
    await warmUp().execute(new AbortController().signal);

    const run = whisperRuns()[0]!;
    expect(run.args).toEqual(['-m', '/data/models/ggml-small.bin', '-f', expect.stringMatching(/arc-warmup-[\w-]+\.wav$/), '-l', 'en', '-t', '2', '-nt']);
    expect(files.written).toHaveLength(1);
    const sample = new DataView(files.written[0]!.content.buffer);
    expect(files.written[0]!.content).toHaveLength(44 + 32_000);
    expect(String.fromCharCode(...files.written[0]!.content.subarray(0, 4))).toBe('RIFF');
    expect(sample.getUint32(24, true)).toBe(16_000);
    expect(files.removed).toContain(files.written[0]!.path);
    expect(harness.devices.current()).toEqual({ kind: 'coreml' });
  });

  it('should use every CPU thread when the setting is 0', async () => {
    settings = new StubRuntimeSettings({ STT_MODEL: 'small', STT_THREADS: 0 });

    await warmUp().execute(new AbortController().signal);

    expect(Number(whisperRuns()[0]!.args[whisperRuns()[0]!.args.indexOf('-t') + 1])).toBeGreaterThan(0);
  });

  it('should run the CPU build of whisper-cli from the PATH when none is installed', async () => {
    files.present.delete('/data/speech/bin/whisper-cli');
    runner.runResult = async () => ({ exitCode: 0, output: WHISPER_OUTPUT_CPU });

    await warmUp().execute(new AbortController().signal);

    expect(runner.runs.find(run => run.command === 'whisper-cli')).toBeDefined();
  });

  describe('a GPU that fails', () => {
    beforeEach(() => {
      answers = [{ exitCode: 1, output: WHISPER_OUTPUT_VULKAN }, { exitCode: 0, output: WHISPER_OUTPUT_CPU }];
    });

    it('should be run again on the CPU with -ng, recorded as unusable and the CPU as the device', async () => {
      await warmUp().execute(new AbortController().signal);

      expect(whisperRuns()).toHaveLength(2);
      expect(whisperRuns()[0]!.args).not.toContain('-ng');
      expect(whisperRuns()[1]!.args).toContain('-ng');
      expect(harness.devices.unusableGpu()).toBe('NVIDIA GeForce RTX 3060');
      expect(harness.devices.current()).toEqual({ kind: 'cpu' });
    });

    it('should not be tried again by the next warm-up', async () => {
      await warmUp().execute(new AbortController().signal);
      const saved = harness.lockedFiles.contents.get(DEVICE_RECORD_PATH)!;
      answers = [{ exitCode: 0, output: WHISPER_OUTPUT_CPU }];
      const before = whisperRuns().length;

      const next = warmUp();
      harness.lockedFiles.contents.set(DEVICE_RECORD_PATH, saved);
      await harness.devices.load();
      await next.execute(new AbortController().signal);

      expect(whisperRuns()).toHaveLength(before + 1);
      expect(whisperRuns()[before]!.args).toContain('-ng');
    });

    it('should fail when the CPU run fails too, without blaming the GPU', async () => {
      answers = [{ exitCode: 1, output: 'boom' }];

      await expect(warmUp().execute(new AbortController().signal)).rejects.toMatchObject({
        name: 'SpeechWarmUpError',
        message: 'Speech recognition was installed but did not run on this computer.',
      });

      expect(harness.devices.unusableGpu()).toBeNull();
    });
  });

  it('should fail without a second try when the run already stayed off the GPU', async () => {
    settings = new StubRuntimeSettings({ STT_MODEL: 'small', STT_DEVICE: 'cpu' });
    answers = [{ exitCode: 1, output: 'boom' }];

    await expect(warmUp().execute(new AbortController().signal)).rejects.toMatchObject({ name: 'SpeechWarmUpError' });

    expect(whisperRuns()).toHaveLength(1);
    expect(whisperRuns()[0]!.args).toContain('-ng');
  });

  describe('with the device set to gpu', () => {
    beforeEach(() => {
      settings = new StubRuntimeSettings({ STT_MODEL: 'small', STT_DEVICE: 'gpu' });
    });

    it('should fail visibly, with no run on the CPU, when the GPU run fails', async () => {
      answers = [{ exitCode: 1, output: WHISPER_OUTPUT_VULKAN }];

      await expect(warmUp().execute(new AbortController().signal)).rejects.toMatchObject({
        name: 'SpeechWarmUpError',
        message: 'The GPU could not run speech recognition, and the speech device is set to use one.',
      });

      expect(whisperRuns()).toHaveLength(1);
      expect(harness.devices.unusableGpu()).toBeNull();
    });

    it('should fail visibly when whisper.cpp found no GPU to run on', async () => {
      answers = [{ exitCode: 0, output: WHISPER_OUTPUT_CPU }];

      await expect(warmUp().execute(new AbortController().signal)).rejects.toMatchObject({
        message: 'No GPU is available to speech recognition, and the speech device is set to use one.',
      });
    });

    it('should accept a GPU', async () => {
      await expect(warmUp().execute(new AbortController().signal)).resolves.toBeUndefined();
    });
  });

  it('should stop with the reason of the signal when it aborts, and delete the sample', async () => {
    const controller = new AbortController();
    runner.runResult = async () => {
      controller.abort(new Error('cancelled'));
      return { exitCode: 1, output: '' };
    };

    await expect(warmUp().execute(controller.signal)).rejects.toThrow('cancelled');

    expect(files.removed).toContain(files.written[0]!.path);
  });
});
