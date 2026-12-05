import { describe, expect, it } from '@rstest/core';

import { CUDA_ARCHIVE, speechCatalogOf } from '../testing/speech-catalog.fixture.js';
import { DEVICE_RECORD_PATH, speechDevicesOf } from '../testing/speech-device.fixture.js';
import {
  WHISPER_OUTPUT_COREML,
  WHISPER_OUTPUT_CPU,
  WHISPER_OUTPUT_CUDA,
  WHISPER_OUTPUT_METAL,
  WHISPER_OUTPUT_NO_GPU,
  WHISPER_OUTPUT_VULKAN,
} from '../testing/whisper-output.fixture.js';


const RTX = 'NVIDIA GeForce RTX 3060, 12288, 552.22';

describe('SpeechDeviceService', () => {
  describe('reading the device from the output of a warm-up', () => {
    it.each([
      ['Metal with a Core ML encoder', WHISPER_OUTPUT_COREML, { kind: 'coreml' }],
      ['Metal alone', WHISPER_OUTPUT_METAL, { kind: 'metal' }],
      ['the CPU, from a run with -ng', WHISPER_OUTPUT_CPU, { kind: 'cpu' }],
      ['no GPU found', WHISPER_OUTPUT_NO_GPU, { kind: 'cpu' }],
      ['an unrecognized backend', 'whisper_backend_init_gpu: using SYCL0 backend', { kind: 'cpu' }],
    ])('should read %s', async (_name, output, device) => {
      const { devices } = speechDevicesOf();

      await expect(devices.recordRun(output)).resolves.toEqual(device);
      expect(devices.current()).toEqual(device);
    });

    it('should name the Vulkan GPU the backend number points to, without its driver', async () => {
      const { devices } = speechDevicesOf();

      await expect(devices.recordRun(WHISPER_OUTPUT_VULKAN)).resolves.toEqual({ kind: 'vulkan', name: 'NVIDIA GeForce RTX 3060' });
      expect(devices.cuda()).toEqual({ state: 'unavailable', bytes: 0 });
    });

    it('should name the CUDA GPU', async () => {
      const { devices } = speechDevicesOf();

      await expect(devices.recordRun(WHISPER_OUTPUT_CUDA)).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GeForce RTX 3060' });
    });

    it('should fall back to a generic name when the backend does not list its devices', async () => {
      const { devices } = speechDevicesOf();

      await expect(devices.recordRun('whisper_backend_init_gpu: using Vulkan3 backend')).resolves.toEqual({ kind: 'vulkan', name: 'Vulkan GPU' });
      await expect(devices.recordRun('whisper_backend_init_gpu: using CUDA0 backend')).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GPU' });
    });

    it('should take the memory of an NVIDIA GPU from nvidia-smi', async () => {
      const { devices } = speechDevicesOf({ nvidia: RTX });
      await devices.prepare();

      await expect(devices.recordRun(WHISPER_OUTPUT_VULKAN)).resolves.toEqual({ kind: 'vulkan', name: 'NVIDIA GeForce RTX 3060', memoryMb: 12288 });
      await expect(devices.recordRun(WHISPER_OUTPUT_CUDA)).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GeForce RTX 3060', memoryMb: 12288 });
      await expect(devices.recordRun('whisper_backend_init_gpu: using CUDA0 backend')).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GeForce RTX 3060', memoryMb: 12288 });
    });

    it('should take the memory of the NVIDIA GPU of the same name when nvidia-smi lists several', async () => {
      const { devices } = speechDevicesOf({ nvidia: `NVIDIA Tesla T4, 16384, 552.22\n${RTX}` });
      await devices.prepare();

      await expect(devices.recordRun(WHISPER_OUTPUT_CUDA)).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GeForce RTX 3060', memoryMb: 12288 });
    });

    it('should take the memory of the nvidia-smi entry with the CUDA index when no name matches', async () => {
      const { devices } = speechDevicesOf({ nvidia: 'NVIDIA Tesla T4, 16384, 552.22' });
      await devices.prepare();

      await expect(devices.recordRun(WHISPER_OUTPUT_CUDA)).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GeForce RTX 3060', memoryMb: 16384 });
    });

    it('should not wait for nvidia-smi longer than its timeout, and stop with the signal of the caller', async () => {
      const { devices, runner } = speechDevicesOf({ nvidia: RTX });
      const controller = new AbortController();

      await devices.prepare();
      await devices.prepare(controller.signal);
      controller.abort();

      expect(runner.runs[0]!.signal!.aborted).toBe(false);
      expect(runner.runs[1]!.signal!.aborted).toBe(true);
    });

    it('should not claim memory for a GPU of another vendor', async () => {
      const { devices } = speechDevicesOf({ nvidia: RTX });
      await devices.prepare();

      const output = 'ggml_vulkan: 0 = AMD Radeon RX 6600 (RADV NAVI23) | uma: 0 | fp16: 1\nwhisper_backend_init_gpu: using Vulkan0 backend';
      await expect(devices.recordRun(output)).resolves.toEqual({ kind: 'vulkan', name: 'AMD Radeon RX 6600' });
    });
  });

  describe('the NVIDIA GPU and the CUDA offer', () => {
    it('should offer CUDA when an NVIDIA GPU is there, an archive is published and the tools are installed', async () => {
      const catalog = speechCatalogOf({ cuda: CUDA_ARCHIVE });
      const { devices, files } = speechDevicesOf({ nvidia: RTX, catalog });
      files.present.add('/data/speech/bin');
      await devices.prepare();
      await devices.recordRun(WHISPER_OUTPUT_CPU);

      expect(devices.cuda()).toEqual({ state: 'offered', bytes: CUDA_ARCHIVE.size });

      files.present.add('/data/speech/bin/libggml-cuda.so');
      expect(devices.cuda()).toEqual({ state: 'installed', bytes: 0 });
    });

    it.each([
      ['no archive is published', speechCatalogOf(), RTX],
      ['no NVIDIA GPU is found', speechCatalogOf({ cuda: CUDA_ARCHIVE }), undefined],
    ])('should not offer CUDA when %s', async (_name, catalog, nvidia) => {
      const { devices, files } = speechDevicesOf({ nvidia, catalog });
      files.present.add('/data/speech/bin');
      await devices.prepare();
      await devices.recordRun(WHISPER_OUTPUT_CPU);

      expect(devices.cuda()).toEqual({ state: 'unavailable', bytes: 0 });
    });

    it('should not offer CUDA when the tools are not installed in the data folder', async () => {
      const { devices } = speechDevicesOf({ nvidia: RTX, catalog: speechCatalogOf({ cuda: CUDA_ARCHIVE }) });
      await devices.prepare();
      await devices.recordRun(WHISPER_OUTPUT_CPU);

      expect(devices.cuda().state).toBe('unavailable');
    });

    it('should find an NVIDIA GPU in the output when nvidia-smi is not there', async () => {
      const { devices, files, lockedFiles } = speechDevicesOf({ catalog: speechCatalogOf({ cuda: CUDA_ARCHIVE }) });
      files.present.add('/data/speech/bin');

      await devices.recordRun(WHISPER_OUTPUT_VULKAN);

      expect(JSON.parse(lockedFiles.contents.get(DEVICE_RECORD_PATH)!).nvidia).toBe('NVIDIA GeForce RTX 3060');
      expect(devices.cuda().state).toBe('offered');
    });

    it('should not call the backend installed where the system has no backend file to look for', async () => {
      const catalog = speechCatalogOf({ cuda: CUDA_ARCHIVE, cudaBackend: false });
      const { devices, files } = speechDevicesOf({ nvidia: RTX, catalog });
      files.present.add('/data/speech/bin');
      await devices.prepare();
      await devices.recordRun(WHISPER_OUTPUT_CPU);

      expect(devices.cuda().state).toBe('offered');
    });

    it('should read a nvidia-smi line without a memory figure or a driver', async () => {
      const { devices } = speechDevicesOf({ nvidia: 'NVIDIA Tesla, [N/A], 535.1' });
      await devices.prepare();
      await expect(devices.recordRun(WHISPER_OUTPUT_CUDA)).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GeForce RTX 3060' });

      const incomplete = speechDevicesOf({ nvidia: 'NVIDIA Tesla' });
      await incomplete.devices.prepare();
      await expect(incomplete.devices.recordRun(WHISPER_OUTPUT_CUDA)).resolves.toEqual({ kind: 'cuda', name: 'NVIDIA GeForce RTX 3060' });
    });
  });

  describe('a GPU that failed', () => {
    it('should record it, use the CPU from then on in auto mode and keep the record across restarts', async () => {
      const { devices, lockedFiles, files, settings } = speechDevicesOf({ nvidia: RTX });
      await devices.prepare();
      expect(devices.cpuOnly()).toBe(false);

      await devices.markGpuUnusable(WHISPER_OUTPUT_VULKAN);

      expect(devices.unusableGpu()).toBe('NVIDIA GeForce RTX 3060');
      expect(devices.cpuOnly()).toBe(true);
      settings.set('STT_DEVICE', 'gpu');
      expect(devices.cpuOnly()).toBe(false);

      const restarted = speechDevicesOf({ nvidia: RTX, files });
      restarted.lockedFiles.contents.set(DEVICE_RECORD_PATH, lockedFiles.contents.get(DEVICE_RECORD_PATH)!);
      await restarted.devices.load();
      expect(restarted.devices.unusableGpu()).toBe('NVIDIA GeForce RTX 3060');
    });

    it.each([
      ['a CUDA device', WHISPER_OUTPUT_CUDA, undefined, 'NVIDIA GeForce RTX 3060'],
      ['a Vulkan device', WHISPER_OUTPUT_VULKAN.replace('Vulkan1', 'Vulkan0'), undefined, 'Intel(R) UHD Graphics 630'],
      ['no device in the output', 'crash', undefined, 'the GPU'],
      ['nvidia-smi', 'crash', RTX, 'NVIDIA GeForce RTX 3060'],
    ])('should name the GPU after %s', async (_name, output, nvidia, name) => {
      const { devices } = speechDevicesOf({ nvidia });
      await devices.prepare();

      await devices.markGpuUnusable(output.replace(/^whisper_backend.*$/m, ''));

      expect(devices.unusableGpu()).toBe(name);
    });

    it('should give the GPU another chance when the driver changes', async () => {
      const first = speechDevicesOf({ nvidia: RTX });
      await first.devices.prepare();
      await first.devices.markGpuUnusable('crash');
      await first.devices.recordRun(WHISPER_OUTPUT_CPU);

      const sameDriver = speechDevicesOf({ nvidia: RTX });
      sameDriver.lockedFiles.contents.set(DEVICE_RECORD_PATH, first.lockedFiles.contents.get(DEVICE_RECORD_PATH)!);
      await sameDriver.devices.load();
      await expect(sameDriver.devices.needsWarmUp()).resolves.toBe(false);
      await sameDriver.devices.prepare();
      expect(sameDriver.devices.unusableGpu()).toBe('NVIDIA GeForce RTX 3060');

      const newDriver = speechDevicesOf({ nvidia: 'NVIDIA GeForce RTX 3060, 12288, 560.00' });
      newDriver.lockedFiles.contents.set(DEVICE_RECORD_PATH, first.lockedFiles.contents.get(DEVICE_RECORD_PATH)!);
      await newDriver.devices.load();
      await expect(newDriver.devices.needsWarmUp()).resolves.toBe(true);
      await newDriver.devices.prepare();
      expect(newDriver.devices.unusableGpu()).toBeNull();
      expect(newDriver.devices.cpuOnly()).toBe(false);
    });
  });

  describe('the setting and what the last run showed', () => {
    it('should stay off the GPU when the setting says cpu', () => {
      expect(speechDevicesOf({ device: 'cpu' }).devices.cpuOnly()).toBe(true);
      expect(speechDevicesOf({ device: 'auto' }).devices.cpuOnly()).toBe(false);
    });

    it('should say whether a failed run may have used the GPU: unless the warm-up ran on the CPU', async () => {
      const { devices } = speechDevicesOf();
      expect(devices.mayHaveUsedGpu()).toBe(true);

      await devices.recordRun(WHISPER_OUTPUT_CPU);
      expect(devices.mayHaveUsedGpu()).toBe(false);

      await devices.recordRun(WHISPER_OUTPUT_METAL);
      expect(devices.mayHaveUsedGpu()).toBe(true);
    });

    it('should need a warm-up until a device is known', async () => {
      const { devices } = speechDevicesOf();
      await expect(devices.needsWarmUp()).resolves.toBe(true);

      await devices.prepare();
      await devices.recordRun(WHISPER_OUTPUT_CPU);

      await expect(devices.needsWarmUp()).resolves.toBe(false);
    });
  });

  describe('the saved record', () => {
    it.each([
      ['a file that is not an object', 'null'],
      ['a file of the wrong shapes', '{"fingerprint":3,"device":{"kind":"quantum"},"nvidia":1,"unusableGpu":[]}'],
    ])('should start empty from %s', async (_name, content) => {
      const { devices, lockedFiles } = speechDevicesOf();
      lockedFiles.contents.set(DEVICE_RECORD_PATH, content);

      await devices.load();

      expect(devices.current()).toBeNull();
      expect(devices.unusableGpu()).toBeNull();
    });

    it('should read what an earlier run saved', async () => {
      const { devices, lockedFiles } = speechDevicesOf();
      lockedFiles.contents.set(DEVICE_RECORD_PATH, JSON.stringify({ fingerprint: 'f', device: { kind: 'metal' }, nvidia: 'NVIDIA', unusableGpu: 'GPU' }));

      await devices.load();

      expect(devices.current()).toEqual({ kind: 'metal' });
      expect(devices.unusableGpu()).toBe('GPU');
    });

    it('should tell its listeners of a change, and forget everything when told to', async () => {
      const { devices } = speechDevicesOf();
      const calls: string[] = [];
      const stop = devices.onChange(() => calls.push('changed'));

      await devices.recordRun(WHISPER_OUTPUT_METAL);
      devices.forget();
      stop();
      devices.forget();

      expect(calls).toEqual(['changed', 'changed']);
      expect(devices.current()).toBeNull();
    });
  });
});
