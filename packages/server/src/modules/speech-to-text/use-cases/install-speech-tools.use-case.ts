import type { CodedFields } from '@agent-remote-control/protocol/message-text';
import { codedFieldsOf, type MessageCode, messageOf, reasonOf } from '@agent-remote-control/protocol/server-message';
import type { SpeechPart, SpeechStep } from '@agent-remote-control/protocol/speech';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { encoderUrl, modelUrl, type SpeechModelOffer, type SpeechToolsArchive } from '../constants/speech-downloads.constant.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { SpeechWarmUpError } from '../models/speech-warm-up.error.js';
import { ISpeechDownloaderPort } from '../ports/speech-downloader.port.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';
import { SpeechCatalogService } from '../services/speech-catalog.service.js';
import { SpeechDeviceService } from '../services/speech-device.service.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';

import { WarmUpSpeechUseCase } from './warm-up-speech.use-case.js';


export type SpeechInstallOutcome =
  | { readonly ok: true }
  | ({ readonly ok: false; readonly cancelled: boolean; readonly reason: string; readonly stage?: 'warmup' } & CodedFields<MessageCode>);

export type SpeechInstallProgress = { readonly part: SpeechStep; readonly progress: number };

export type SpeechInstallOptions = {
  /** Also installs the NVIDIA GPU backend, when it is offered. */
  readonly cuda?: boolean;
};

type PlannedPart = { readonly part: SpeechPart; readonly bytes: number };

const MARGIN_BYTES = 100 * 1024 * 1024;
/** Archives take room twice: the download and what is unpacked from it. */
const ARCHIVE_PARTS: ReadonlySet<SpeechPart> = new Set(['tools', 'encoder', 'cuda']);
const MODEL_PARTS: ReadonlySet<SpeechPart> = new Set(['model', 'encoder']);
const megabytes = (bytes: number) => Math.ceil(bytes / (1024 * 1024));

/** An archive entry that would be written outside the folder it is unpacked into. */
const isUnsafeEntry = (entry: string): boolean =>
  /^([\\/]|[A-Za-z]:)/.test(entry) || entry.split(/[\\/]/).includes('..');

/**
 * Downloads what speech recognition lacks. Every file goes to a `.part` file that a later attempt resumes, and it is
 * used only after its checksum matches: models and encoders are renamed into place, archives are unpacked into a
 * temporary folder that is then swapped in, so a half-done setup is never used. A warm-up transcription ends the run.
 * Callers while a run is going share it, whichever device started it.
 */
@Injectable()
export class InstallSpeechToolsUseCase {
  private readonly logger = new Logger(InstallSpeechToolsUseCase.name);
  /** What callers wait on: the run, and the wait for an exclusive task before it starts. */
  private shared?: Promise<SpeechInstallOutcome>;
  private running?: Promise<SpeechInstallOutcome>;
  private controller?: AbortController;
  private current?: SpeechInstallProgress;
  private readonly listeners = new Set<() => void>();
  /** Ends when the exclusive task that is running, or the last one, has ended. */
  private exclusive: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly lock: SpeechToolsLockService,
    private readonly devices: SpeechDeviceService,
    private readonly warmUp: WarmUpSpeechUseCase,
    @Inject(ISpeechDownloaderPort) private readonly downloader: ISpeechDownloaderPort,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly environment: ServerEnvironmentService,
  ) {}

  /** Never rejects; a call while a run is going gets that run's outcome, whatever options it brings. */
  execute(options: SpeechInstallOptions = {}): Promise<SpeechInstallOutcome> {
    this.shared ??= this.exclusive.then(() => this.begin(options.cuda === true));
    return this.shared;
  }

  /** The step being installed and how far the whole setup is; `undefined` while none runs. */
  progress(): SpeechInstallProgress | undefined {
    return this.current;
  }

  cancel(): void {
    this.controller?.abort();
  }

  /** Resolves when no run is going, which is at once when none is. */
  async whenIdle(): Promise<void> {
    await this.running;
  }

  /**
   * Stops the run and waits for it, then does the task while no run can start: a run requested meanwhile begins when the
   * task ends. A rejection of the task reaches only the caller.
   */
  exclusively<T>(task: () => Promise<T>): Promise<T> {
    const run = this.exclusive.then(async () => {
      this.cancel();
      await this.whenIdle();
      return task();
    });
    this.exclusive = run.catch(() => undefined);
    return run;
  }

  /** Called when the run starts, moves along or ends; returns the function that stops listening. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private begin(cuda: boolean): Promise<SpeechInstallOutcome> {
    const controller = new AbortController();
    this.controller = controller;
    this.running = this.attempt(controller.signal, cuda).finally(() => {
      this.shared = undefined;
      this.running = undefined;
      this.controller = undefined;
      this.current = undefined;
      this.notify();
    });
    return this.running;
  }

  /** Runs again when `STT_MODEL` changed meanwhile, so the run ends with the model the settings name now. */
  private async attempt(signal: AbortSignal, cuda: boolean): Promise<SpeechInstallOutcome> {
    try {
      let model: string;
      let withCuda = cuda;
      do {
        model = this.parts.modelName();
        const outcome = await this.pass(model, withCuda, signal);
        if (!outcome.ok) {
          return outcome;
        }
        withCuda = false;
      } while (this.parts.modelName() !== model);
      return { ok: true };
    } catch (error) {
      if (signal.aborted) {
        return { ok: false, cancelled: true, ...reasonOf('speech.cancelled') };
      }
      if (error instanceof SpeechWarmUpError) {
        return { ok: false, cancelled: false, reason: error.message, ...codedFieldsOf(error), stage: 'warmup' };
      }
      if (error instanceof SpeechSetupError) {
        return { ok: false, cancelled: false, reason: error.message, ...codedFieldsOf(error) };
      }
      this.logger.error(`speech_install_failed: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, cancelled: false, ...reasonOf('speech.installFailed') };
    }
  }

  private async pass(model: string, cuda: boolean, signal: AbortSignal): Promise<SpeechInstallOutcome> {
    const missing = this.parts.missing(model);
    const plan: PlannedPart[] = missing.filter(item => item.available);
    const cudaArchive = this.catalog.cudaArchive();
    if (cuda && cudaArchive !== undefined && this.devices.cuda().state === 'offered') {
      plan.push({ part: 'cuda', bytes: cudaArchive.size });
    }
    if (plan.length === 0 && missing.length > 0) {
      return { ok: false, cancelled: false, ...reasonOf('speech.notOffered') };
    }
    await this.ensureSpace(plan, model);
    const total = plan.reduce((sum, item) => sum + item.bytes, 0);
    let done = 0;
    for (const item of plan) {
      const base = done;
      this.report(item.part, base / total);
      await this.install(item.part, model, signal, fraction => this.report(item.part, (base + item.bytes * fraction) / total));
      done += item.bytes;
    }
    if (plan.length > 0 || (await this.devices.needsWarmUp(signal))) {
      this.report('warmup', 1);
      await this.warmUp.execute(signal);
    }
    return { ok: true };
  }

  /** Room for what is still to download and unpack, checked on each volume the files go to. */
  private async ensureSpace(plan: readonly PlannedPart[], model: string): Promise<void> {
    const directories = {
      speech: this.parts.speechDirectory(),
      models: this.parts.modelsDirectory(),
    };
    await this.files.ensureDirectory(directories.speech);
    await this.files.ensureDirectory(directories.models);
    const neededByVolume = new Map<string, { directory: string; bytes: number }>();
    for (const item of plan) {
      const directory = MODEL_PARTS.has(item.part) ? directories.models : directories.speech;
      const have = Math.min(item.bytes, await this.files.size(this.partPath(item.part, model)));
      const bytes = item.bytes - have + (ARCHIVE_PARTS.has(item.part) ? item.bytes : 0);
      const volume = await this.files.volumeOf(directory);
      neededByVolume.set(volume, { directory, bytes: (neededByVolume.get(volume)?.bytes ?? MARGIN_BYTES) + bytes });
    }
    for (const { directory, bytes } of neededByVolume.values()) {
      if (await this.files.freeBytes(directory) < bytes) {
        throw new SpeechSetupError(messageOf('speech.noDiskSpace', { megabytes: megabytes(bytes) }));
      }
    }
  }

  private report(step: SpeechStep, fraction: number): void {
    const progress = Math.min(1, Math.max(0, Math.round(fraction * 100) / 100));
    if (this.current?.part !== step || this.current.progress !== progress) {
      this.current = { part: step, progress };
      this.notify();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  /** The `.part` file a part downloads to. */
  private partPath(part: SpeechPart, model: string): string {
    switch (part) {
      case 'tools':
        return this.archivePartPath(this.catalog.toolsArchive()!);
      case 'cuda':
        return this.archivePartPath(this.catalog.cudaArchive()!);
      case 'model':
        return `${this.parts.downloadedModelFile(model)}.part`;
      case 'encoder':
        return this.fileSystem.joinPath(this.parts.modelsDirectory(), `${basename(this.parts.encoderDirectory(model))}.zip.part`);
    }
  }

  private archivePartPath(archive: SpeechToolsArchive): string {
    return this.fileSystem.joinPath(this.parts.speechDirectory(), 'downloads', `${archive.url.split('/').pop()}.part`);
  }

  private install(part: SpeechPart, model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    switch (part) {
      case 'tools':
        return this.installTools(signal, onFraction);
      case 'cuda':
        return this.installCuda(signal, onFraction);
      case 'model':
        return this.installModel(model, signal, onFraction);
      case 'encoder':
        return this.installEncoder(model, signal, onFraction);
    }
  }

  private async installTools(signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const archive = this.catalog.toolsArchive()!;
    const archivePath = this.partPath('tools', '');
    await this.files.ensureDirectory(this.fileSystem.joinPath(this.parts.speechDirectory(), 'downloads'));
    await this.fetchVerified(archive.url, archive.sha256, archivePath, signal, onFraction);
    await this.lock.assertUnlocked(signal);
    const unpacked = this.fileSystem.joinPath(this.parts.speechDirectory(), `.unpack-${randomUUID()}`);
    try {
      await this.unpack(archivePath, unpacked, signal);
      await this.lock.assertUnlocked(signal);
      await this.replace(this.fileSystem.joinPath(unpacked, 'bin'), this.parts.binDirectory());
    } finally {
      await this.files.remove(unpacked);
      await this.files.remove(archivePath);
    }
    if (!this.files.exists(this.parts.installedExecutable('whisper-cli')) || !this.files.exists(this.parts.installedExecutable('ffmpeg'))) {
      throw new SpeechSetupError(messageOf('speech.toolsIncomplete'));
    }
  }

  /**
   * The CUDA archive holds the backend and the CUDA runtime, which go beside the files of the tools archive. The backend
   * file is what `SpeechDeviceService.cuda()` looks for, so it is moved last: an interrupted move never reports the backend
   * installed without its runtime. Replacing the tools archive swaps `bin/` as a whole and so removes these files; the
   * device service then offers CUDA again.
   */
  private async installCuda(signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const archive = this.catalog.cudaArchive()!;
    const archivePath = this.partPath('cuda', '');
    await this.files.ensureDirectory(this.fileSystem.joinPath(this.parts.speechDirectory(), 'downloads'));
    await this.fetchVerified(archive.url, archive.sha256, archivePath, signal, onFraction);
    await this.lock.assertUnlocked(signal);
    const unpacked = this.fileSystem.joinPath(this.parts.speechDirectory(), `.unpack-${randomUUID()}`);
    try {
      await this.unpack(archivePath, unpacked, signal);
      const bin = this.fileSystem.joinPath(unpacked, 'bin');
      const backend = this.catalog.cudaBackendFile()!;
      const last = this.fileSystem.joinPath(unpacked, 'backend');
      if (!this.files.exists(this.fileSystem.joinPath(bin, backend))) {
        throw new SpeechSetupError(messageOf('speech.gpuFilesIncomplete'));
      }
      await this.files.ensureDirectory(last);
      await this.files.rename(this.fileSystem.joinPath(bin, backend), this.fileSystem.joinPath(last, backend));
      await this.lock.assertUnlocked(signal);
      await this.files.moveContents(bin, this.parts.binDirectory());
      await this.files.moveContents(last, this.parts.binDirectory());
    } finally {
      await this.files.remove(unpacked);
      await this.files.remove(archivePath);
    }
    if (this.devices.cuda().state !== 'installed') {
      throw new SpeechSetupError(messageOf('speech.gpuFilesIncomplete'));
    }
  }

  private offerOf(model: string): SpeechModelOffer {
    return this.catalog.models().find(offer => offer.name === model)!;
  }

  private async installModel(model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const url = modelUrl(model);
    const checksum = this.offerOf(model).sha256;
    const file = this.parts.downloadedModelFile(model);
    await this.files.ensureDirectory(this.parts.modelsDirectory());
    await this.fetchVerified(url, checksum, `${file}.part`, signal, onFraction);
    await this.files.rename(`${file}.part`, file);
  }

  private async installEncoder(model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const url = encoderUrl(model);
    const checksum = this.offerOf(model).encoderSha256;
    const destination = this.parts.encoderDirectory(model);
    const archivePath = this.partPath('encoder', model);
    await this.files.ensureDirectory(this.parts.modelsDirectory());
    await this.fetchVerified(url, checksum, archivePath, signal, onFraction);
    const unpacked = this.fileSystem.joinPath(this.parts.modelsDirectory(), `.encoder-${randomUUID()}`);
    try {
      await this.unpack(archivePath, unpacked, signal);
      await this.replace(this.fileSystem.joinPath(unpacked, basename(destination)), destination);
    } finally {
      await this.files.remove(unpacked);
      await this.files.remove(archivePath);
    }
  }

  /** Puts `source` where `destination` is, keeping what was there until the new one is in place and restoring it on failure. */
  private async replace(source: string, destination: string): Promise<void> {
    const aside = `${destination}.old-${randomUUID()}`;
    const existed = this.files.exists(destination);
    if (existed) {
      await this.files.rename(destination, aside);
    }
    try {
      await this.files.rename(source, destination);
    } catch (error) {
      if (existed) {
        await this.files.rename(aside, destination);
      }
      throw error;
    }
    if (existed) {
      await this.files.remove(aside);
    }
  }

  private async fetchVerified(
    url: string,
    checksum: string,
    partPath: string,
    signal: AbortSignal,
    onFraction: (fraction: number) => void,
  ): Promise<void> {
    await this.downloader.download(url, partPath, {
      signal,
      onProgress: (received, total) => onFraction(total > 0 ? received / total : 0),
    });
    if (await this.files.sha256(partPath, signal) !== checksum) {
      await this.files.remove(partPath);
      throw new SpeechSetupError(messageOf('speech.checksumMismatch'));
    }
  }

  /**
   * `tar` reads gzip and zip alike: it ships with macOS, Linux and Windows 10 and later, where the one in
   * `System32` is used because another `tar` on the `PATH` may not read zip. The listing is checked first, so an entry
   * that would land outside the folder rejects the archive before anything is written.
   */
  private async unpack(archivePath: string, directory: string, signal: AbortSignal): Promise<void> {
    const tar = this.catalog.platform() === 'win32'
      ? this.fileSystem.joinPath(this.environment.windowsSystemDirectory(), 'tar.exe')
      : 'tar';
    const listing = await this.processRunner.run(tar, ['-tf', archivePath], { signal });
    if (listing.exitCode !== 0) {
      this.logger.warn(`speech_unpack_failed: ${listing.output.trim().slice(-300)}`);
      throw new SpeechSetupError(messageOf('speech.unpackFailed'));
    }
    if (listing.output.split(/\r?\n/).some(entry => isUnsafeEntry(entry.trim()))) {
      throw new SpeechSetupError(messageOf('speech.archiveEscapes'));
    }
    await this.files.ensureDirectory(directory);
    const result = await this.processRunner.run(tar, ['-xf', archivePath, '-C', directory], { signal });
    if (result.exitCode !== 0) {
      this.logger.warn(`speech_unpack_failed: ${result.output.trim().slice(-300)}`);
      throw new SpeechSetupError(messageOf('speech.unpackFailed'));
    }
  }
}
