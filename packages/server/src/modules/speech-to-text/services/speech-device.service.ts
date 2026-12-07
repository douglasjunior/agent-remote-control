import { type SpeechCuda, type SpeechDevice, speechDeviceSchema } from '@agent-remote-control/protocol/speech';
import { Inject, Injectable } from '@nestjs/common';
import { release } from 'node:os';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { ILockedFilesPort, type LockedFile } from '../../storage/ports/locked-files.port.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechCatalogService } from './speech-catalog.service.js';


type DeviceRecord = {
  /** What identifies the GPU driver; another value means the driver changed. */
  readonly fingerprint: string;
  /** The device of the last warm-up; `null` until one has run. */
  readonly device: SpeechDevice | null;
  readonly nvidia: string | null;
  /** The GPU that failed; it is not used until the fingerprint changes. */
  readonly unusableGpu: string | null;
};

type NvidiaGpu = { readonly name: string; readonly memoryMb: number | undefined };

/** The GPUs `nvidia-smi` lists, in the order of its indexes, and the driver they share. */
type NvidiaProbe = { readonly gpus: readonly [NvidiaGpu, ...NvidiaGpu[]]; readonly driver: string };

/** `nvidia-smi` answers at once; a driver that hangs must not hold the setup. */
const NVIDIA_SMI_TIMEOUT_MS = 10_000;

const EMPTY_RECORD: DeviceRecord = { fingerprint: '', device: null, nvidia: null, unusableGpu: null };

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function parseRecord(content: unknown): DeviceRecord {
  if (typeof content !== 'object' || content === null) {
    return EMPTY_RECORD;
  }
  const record = content as Record<string, unknown>;
  const device = speechDeviceSchema.safeParse(record['device']);
  return {
    fingerprint: textOrNull(record['fingerprint']) ?? '',
    device: device.success ? device.data : null,
    nvidia: textOrNull(record['nvidia']),
    unusableGpu: textOrNull(record['unusableGpu']),
  };
}

/**
 * The device whisper.cpp runs on, read from the output of the warm-up transcription, and the GPU records that follow:
 * the NVIDIA GPU that makes the CUDA backend worth offering and the GPU that failed, kept in `DATA_DIR/speech` until the
 * driver changes. The driver is identified by what `nvidia-smi` reports and by the operating system release, so a driver
 * of another vendor is noticed only through an operating system update.
 */
@Injectable()
export class SpeechDeviceService {
  private record: DeviceRecord = EMPTY_RECORD;
  private probe: NvidiaProbe | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    @Inject(ILockedFilesPort) private readonly lockedFiles: ILockedFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    private readonly dataDirectory: DataDirectoryService,
    private readonly catalog: SpeechCatalogService,
  ) {}

  /** Reads the records saved by an earlier run. */
  async load(): Promise<void> {
    this.record = await this.file().read();
  }

  /** The device of the last warm-up; `null` until one has run. */
  current(): SpeechDevice | null {
    return this.record.device;
  }

  /** The GPU that failed and is not used until the driver changes. */
  unusableGpu(): string | null {
    return this.record.unusableGpu;
  }

  /** Whether the CUDA backend is installed, can be offered or has no place on this system. */
  cuda(): SpeechCuda {
    const archive = this.catalog.cudaArchive();
    const backend = this.catalog.cudaBackendFile();
    const bin = this.fileSystem.joinPath(this.dataDirectory.resolve(), 'speech', 'bin');
    if (backend !== undefined && this.files.exists(this.fileSystem.joinPath(bin, backend))) {
      return { state: 'installed', bytes: 0 };
    }
    return archive !== undefined && this.record.nvidia !== null && this.files.exists(bin)
      ? { state: 'offered', bytes: archive.size }
      : { state: 'unavailable', bytes: 0 };
  }

  /** Whether `whisper-cli` is told to stay off the GPU: the setting says so, or the GPU failed and the setting is `auto`. */
  cpuOnly(): boolean {
    const mode = this.settings.get('STT_DEVICE');
    return mode === 'cpu' || (mode === 'auto' && this.record.unusableGpu !== null);
  }

  /** Whether a failed run is worth retrying on the CPU: the last warm-up did not already run there. */
  mayHaveUsedGpu(): boolean {
    return this.record.device?.kind !== 'cpu';
  }

  /** True when no warm-up has run or the driver changed since the last one. */
  async needsWarmUp(signal?: AbortSignal): Promise<boolean> {
    return this.record.device === null || (await this.fingerprint(signal)) !== this.record.fingerprint;
  }

  /** Called before a warm-up: a changed driver gives a GPU that failed another chance. */
  async prepare(signal?: AbortSignal): Promise<void> {
    const fingerprint = await this.fingerprint(signal);
    if (fingerprint !== this.record.fingerprint) {
      await this.save({ ...this.record, fingerprint, unusableGpu: null });
    }
  }

  /** Reads the device from the output of a warm-up that ran and keeps it. */
  async recordRun(output: string): Promise<SpeechDevice> {
    const nvidia = this.probe;
    const names = this.gpuNames(output);
    const device = this.deviceOf(output, names, nvidia);
    await this.save({
      ...this.record,
      device,
      nvidia: nvidia?.gpus[0].name ?? names.cuda.concat(names.vulkan).find(name => /nvidia/i.test(name)) ?? null,
    });
    return device;
  }

  /** Records the GPU the output of a failed run names as unusable until the driver changes; the device is the CPU from then on. */
  async markGpuUnusable(output: string): Promise<void> {
    const names = this.gpuNames(output);
    const used = this.deviceOf(output, names, this.probe);
    const name = used.kind === 'vulkan' || used.kind === 'cuda' ? used.name : this.probe?.gpus[0].name ?? names.cuda[0] ?? names.vulkan[0] ?? 'the GPU';
    await this.save({ ...this.record, unusableGpu: name, device: { kind: 'cpu' } });
  }

  /** Called when the speech folder is deleted. */
  forget(): void {
    this.record = EMPTY_RECORD;
    this.notify();
  }

  /** Called when the device, the unusable GPU or the CUDA offer may have changed. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private file(): LockedFile<DeviceRecord> {
    return this.lockedFiles.json(this.fileSystem.joinPath(this.dataDirectory.resolve(), 'speech', 'device.json'), {
      parse: parseRecord,
      empty: EMPTY_RECORD,
    });
  }

  private async save(record: DeviceRecord): Promise<void> {
    this.record = await this.file().update(() => record);
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private async fingerprint(signal?: AbortSignal): Promise<string> {
    this.probe = await this.probeNvidia(signal);
    return `${release()}|${this.probe?.driver ?? ''}`;
  }

  /** `nvidia-smi` is the one tool that names an NVIDIA GPU, its memory and its driver whatever backend whisper.cpp uses. */
  private async probeNvidia(signal?: AbortSignal): Promise<NvidiaProbe | null> {
    const timeout = AbortSignal.timeout(NVIDIA_SMI_TIMEOUT_MS);
    const result = await this.processRunner.run(
      'nvidia-smi',
      ['--query-gpu=name,memory.total,driver_version', '--format=csv,noheader,nounits'],
      { signal: signal ? AbortSignal.any([signal, timeout]) : timeout },
    );
    if (result.exitCode !== 0) {
      return null;
    }
    const gpus: NvidiaGpu[] = [];
    let driver = '';
    for (const line of result.output.split(/\r?\n/)) {
      const [name, memory, version] = line.split(',').map(part => part.trim());
      if (name && version) {
        const memoryMb = Number.parseInt(memory ?? '', 10);
        gpus.push({ name, memoryMb: memoryMb > 0 ? memoryMb : undefined });
        driver ||= version;
      }
    }
    const [first, ...others] = gpus;
    return first ? { gpus: [first, ...others], driver } : null;
  }

  /** The names of the Vulkan and CUDA devices whisper.cpp lists, in the order of their numbers. */
  private gpuNames(output: string): { readonly vulkan: string[]; readonly cuda: string[] } {
    const vulkan: string[] = [];
    for (const [, index, name] of output.matchAll(/ggml_vulkan: (\d+) = (.*?) \| /g)) {
      vulkan[Number(index)] = name!.replace(/ \([^()]*\)$/, '');
    }
    const cuda: string[] = [];
    for (const [, index, name] of output.matchAll(/^\s*Device (\d+): (.+?), compute capability/gm)) {
      cuda[Number(index)] = name!;
    }
    return { vulkan, cuda };
  }

  private deviceOf(
    output: string,
    names: { readonly vulkan: string[]; readonly cuda: string[] },
    nvidia: NvidiaProbe | null,
  ): SpeechDevice {
    if (output.includes('Core ML model loaded')) {
      return { kind: 'coreml' };
    }
    const [, label = '', number = '0'] = /whisper_backend_init_gpu: using ([A-Za-z]+)(\d*) backend/.exec(output) ?? [];
    switch (label) {
      case 'Metal':
        return { kind: 'metal' };
      case 'Vulkan': {
        const name = names.vulkan[Number(number)] ?? 'Vulkan GPU';
        return { kind: 'vulkan', name, ...this.memoryOf(name, undefined, nvidia) };
      }
      case 'CUDA': {
        const index = Number(number);
        const name = names.cuda[index] ?? nvidia?.gpus[index]?.name ?? nvidia?.gpus[0].name ?? 'NVIDIA GPU';
        return { kind: 'cuda', name, ...this.memoryOf(name, index, nvidia) };
      }
      default:
        return { kind: 'cpu' };
    }
  }

  /**
   * GPU memory is not in whisper.cpp's output; `nvidia-smi` gives it for the NVIDIA GPU of the same name, or for the CUDA
   * device of the same index when no name matches. The memory of another vendor's GPU stays unknown.
   */
  private memoryOf(name: string, cudaIndex: number | undefined, nvidia: NvidiaProbe | null): { memoryMb?: number } {
    const gpu = nvidia?.gpus.find(candidate => candidate.name.toLowerCase() === name.toLowerCase())
      ?? (cudaIndex === undefined ? undefined : nvidia?.gpus[cudaIndex]);
    return gpu?.memoryMb === undefined ? {} : { memoryMb: gpu.memoryMb };
  }
}
