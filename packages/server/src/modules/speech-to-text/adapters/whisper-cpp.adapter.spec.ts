import { beforeEach, describe, expect, it } from '@rstest/core';
import { availableParallelism } from 'node:os';

import type { IProcessRunnerPort, ProcessRunResult } from '../../child-processes/ports/process-runner.port.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { type SpeechDeviceHarness, speechDevicesOf } from '../testing/speech-device.fixture.js';
import { StubSpeechFiles } from '../testing/stub-speech-files.js';
import { StubSpeechSetup } from '../testing/stub-speech-setup.js';
import { WHISPER_OUTPUT_CPU, WHISPER_OUTPUT_VULKAN } from '../testing/whisper-output.fixture.js';

import { WhisperCppAdapter } from './whisper-cpp.adapter.js';


/** A run that waits until its timeout aborts it. */
const STALLED: ProcessRunResult = { exitCode: -1, output: '' };

describe('WhisperCppAdapter', () => {
  let runs: { command: string; args: readonly string[]; signal?: AbortSignal }[];
  let results: ProcessRunResult[];
  let fileSystem: StubFileSystem;
  let adapter: WhisperCppAdapter;
  let settings: StubRuntimeSettings;
  let setup: StubSpeechSetup;
  let speechFiles: StubSpeechFiles;
  let harness: SpeechDeviceHarness;

  beforeEach(() => {
    settings = new StubRuntimeSettings();
    setup = new StubSpeechSetup();
    speechFiles = new StubSpeechFiles();
    runs = [];
    results = [];
    fileSystem = new StubFileSystem();
    fileSystem.text = '  hello world \n';
    const runner = {
      run: async (command: string, args: readonly string[], options?: { signal?: AbortSignal }) => {
        runs.push({ command, args, signal: options?.signal });
        if (results[0] === STALLED) {
          results.shift();
          await new Promise(resolve => options!.signal!.addEventListener('abort', resolve, { once: true }));
          return { exitCode: 1, output: 'The operation was aborted' };
        }
        return results.shift() ?? { exitCode: 0, output: '' };
      },
    } as unknown as IProcessRunnerPort;
    const parts = new SpeechPartsService(speechFiles, fileSystem, settings, dataDirectoryAt('/data'), speechCatalogOf());
    harness = speechDevicesOf({ settings, files: speechFiles });
    adapter = new WhisperCppAdapter(runner, fileSystem, parts, setup, settings, harness.devices);
  });

  it('should be enabled only while the setup is ready', () => {
    expect(adapter.isEnabled()).toBe(true);

    setup.current = { state: 'installing', part: 'model', progress: 0.5 };
    expect(adapter.isEnabled()).toBe(false);
  });

  it('should run the executables the setup unpacked or the PATH has, before falling back to their names', async () => {
    speechFiles.present.add('/data/speech/bin/whisper-cli');
    fileSystem.addBinary('ffmpeg', '/usr/local/bin/ffmpeg');

    await adapter.transcribe('/tmp/a.mp3');

    expect(runs[0]!.command).toBe('/usr/local/bin/ffmpeg');
    expect(runs[1]!.command).toBe('/data/speech/bin/whisper-cli');
  });

  it('should convert with ffmpeg, run whisper-cli with defaults and clean the temporary files', async () => {
    await expect(adapter.transcribe('/tmp/voice.ogg')).resolves.toBe('hello world');

    const [ffmpeg, whisper] = runs;
    expect(ffmpeg!.command).toBe('ffmpeg');
    const wavPath = ffmpeg!.args.at(-1)!;
    expect(wavPath).toMatch(/\/arc-stt-[\w-]+\.wav$/);
    expect(ffmpeg!.args).toEqual(['-y', '-i', '/tmp/voice.ogg', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath]);
    const base = wavPath.replace(/\.wav$/, '');
    expect(whisper!.command).toBe('whisper-cli');
    expect(whisper!.args).toEqual([
      '-m', '/data/models/ggml-small.bin',
      '-f', wavPath,
      '-l', 'auto',
      '-t', String(availableParallelism()),
      '-nt', '-np',
      '-otxt', '-of', base,
    ]);
    expect(ffmpeg!.signal).toBeInstanceOf(AbortSignal);
    expect(ffmpeg!.signal!.aborted).toBe(false);
    expect(fileSystem.deletedFiles).toEqual([wavPath, `${base}.txt`]);
  });

  it('should derive the model file from STT_MODEL', async () => {
    settings.set('STT_MODEL', 'large-v3-turbo-q5_0');

    await adapter.transcribe('/tmp/a.mp3');

    expect(runs[1]!.args).toEqual(expect.arrayContaining(['-m', '/data/models/ggml-large-v3-turbo-q5_0.bin']));
  });

  it('should honor the settings and the language option', async () => {
    settings.set('STT_FFMPEG_BIN', '/opt/ffmpeg');
    settings.set('STT_WHISPER_BIN', '/opt/whisper');
    settings.set('STT_MODEL_PATH', '/models/large.bin');
    settings.set('STT_LANGUAGE', 'pt');
    settings.set('STT_THREADS', 3);
    settings.set('STT_TIMEOUT_MS', 1000);

    await adapter.transcribe('/tmp/a.mp3');
    await adapter.transcribe('/tmp/a.mp3', { language: 'en' });

    expect(runs[0]!.command).toBe('/opt/ffmpeg');
    expect(runs[1]!.command).toBe('/opt/whisper');
    expect(runs[1]!.args).toEqual(expect.arrayContaining(['-m', '/models/large.bin', '-l', 'pt', '-t', '3']));
    expect(runs[3]!.args).toEqual(expect.arrayContaining(['-l', 'en']));
  });

  it('should return an empty text when whisper writes no transcript', async () => {
    fileSystem.text = null;

    await expect(adapter.transcribe('/tmp/a.mp3')).resolves.toBe('');
  });

  describe('the device', () => {
    const FAILED_ON_GPU: ProcessRunResult = { exitCode: 1, output: `${WHISPER_OUTPUT_VULKAN}\nggml_vulkan: Failed to allocate buffer` };
    const FAILED_NEUTRALLY: ProcessRunResult = { exitCode: 1, output: WHISPER_OUTPUT_VULKAN };
    const rescued: ProcessRunResult = { exitCode: 0, output: '' };
    const converted: ProcessRunResult = { exitCode: 0, output: '' };

    it('should stay off the GPU with -ng when the setting says cpu', async () => {
      settings.set('STT_DEVICE', 'cpu');

      await adapter.transcribe('/tmp/a.mp3');

      expect(runs[1]!.args.at(-1)).toBe('-ng');
    });

    it('should not touch the GPU choice in auto mode while the GPU works', async () => {
      await adapter.transcribe('/tmp/a.mp3');

      expect(runs[1]!.args).not.toContain('-ng');
    });

    it('should run again on the CPU when the GPU fails in auto mode, and record that GPU as unusable', async () => {
      results = [converted, FAILED_ON_GPU, { exitCode: 0, output: '' }, converted, { exitCode: 0, output: '' }];

      await expect(adapter.transcribe('/tmp/a.mp3')).resolves.toBe('hello world');

      expect(runs.map(run => run.args.includes('-ng'))).toEqual([false, false, true]);
      expect(harness.devices.unusableGpu()).toBe('NVIDIA GeForce RTX 3060');

      await adapter.transcribe('/tmp/b.mp3');
      expect(runs.at(-1)!.args).toContain('-ng');
      expect(runs).toHaveLength(5);
    });

    it('should blame the GPU for a failure the CPU rescues only when it happens twice in a row', async () => {
      results = [converted, FAILED_NEUTRALLY, rescued];
      await adapter.transcribe('/tmp/a.mp3');
      expect(harness.devices.unusableGpu()).toBeNull();

      results = [converted, FAILED_NEUTRALLY, rescued];
      await adapter.transcribe('/tmp/b.mp3');

      expect(harness.devices.unusableGpu()).toBe('NVIDIA GeForce RTX 3060');
      expect(harness.devices.current()).toEqual({ kind: 'cpu' });
    });

    it('should forget an unexplained failure once the GPU runs well again', async () => {
      results = [converted, FAILED_NEUTRALLY, rescued, converted, rescued, converted, FAILED_NEUTRALLY, rescued];

      await adapter.transcribe('/tmp/a.mp3');
      await adapter.transcribe('/tmp/b.mp3');
      await adapter.transcribe('/tmp/c.mp3');

      expect(harness.devices.unusableGpu()).toBeNull();
    });

    it('should neither retry nor blame the GPU when the run times out', async () => {
      settings.set('STT_TIMEOUT_MS', 1);
      results = [converted, STALLED];

      await expect(adapter.transcribe('/tmp/a.mp3')).rejects.toThrow('whisper-cli failed (exit 1)');

      expect(runs).toHaveLength(2);
      expect(harness.devices.unusableGpu()).toBeNull();
    });

    it('should fail with the output of the second run when the CPU fails too', async () => {
      results = [converted, FAILED_ON_GPU, { exitCode: 1, output: 'second failure' }];

      await expect(adapter.transcribe('/tmp/a.mp3')).rejects.toThrow('whisper-cli failed (exit 1): second failure');

      expect(harness.devices.unusableGpu()).toBeNull();
    });

    it('should not run again when the device is set to gpu', async () => {
      settings.set('STT_DEVICE', 'gpu');
      results = [converted, FAILED_ON_GPU];

      await expect(adapter.transcribe('/tmp/a.mp3')).rejects.toThrow('whisper-cli failed (exit 1)');

      expect(runs).toHaveLength(2);
    });

    it('should not run again when the warm-up showed the CPU', async () => {
      await harness.devices.recordRun(WHISPER_OUTPUT_CPU);
      results = [converted, { exitCode: 1, output: 'bad model' }];

      await expect(adapter.transcribe('/tmp/a.mp3')).rejects.toThrow('bad model');

      expect(runs).toHaveLength(2);
    });

    it('should not run again when the run already stayed off the GPU', async () => {
      settings.set('STT_DEVICE', 'cpu');
      results = [converted, { exitCode: 1, output: 'bad model' }];

      await expect(adapter.transcribe('/tmp/a.mp3')).rejects.toThrow('bad model');

      expect(runs).toHaveLength(2);
    });
  });

  it('should fail with the tail of the output and still clean up when a command exits non-zero', async () => {
    results = [{ exitCode: 1, output: ` ${'x'.repeat(600)}Invalid data ` }];

    const error = await adapter.transcribe('/tmp/a.mp3').catch((caught: Error) => caught);

    expect((error as Error).message).toMatch(/^ffmpeg failed \(exit 1\): x+Invalid data$/);
    expect((error as Error).message.length).toBeLessThan(560);
    expect(runs).toHaveLength(1);
    expect(fileSystem.deletedFiles).toHaveLength(2);
  });
});
