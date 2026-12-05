import type { SpeechPart } from '@agent-remote-control/protocol/speech';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { basename } from 'node:path';

import { IFileSystemPort } from '../../agent/ports/file-system.port.js';
import { IProcessRunnerPort } from '../../agent/ports/process-runner.port.js';
import { encoderUrl, modelUrl } from '../constants/speech-downloads.constant.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechDownloaderPort } from '../ports/speech-downloader.port.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';
import { SpeechCatalogService } from '../services/speech-catalog.service.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';


export type SpeechInstallOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly cancelled: boolean; readonly reason: string };

export type SpeechInstallProgress = { readonly part: SpeechPart; readonly progress: number };

const MARGIN_BYTES = 100 * 1024 * 1024;

/** Archives take room twice: the download and what is unpacked from it. */
const ARCHIVE_PARTS: ReadonlySet<SpeechPart> = new Set(['tools', 'encoder']);

const megabytes = (bytes: number) => Math.ceil(bytes / (1024 * 1024));

/**
 * Downloads what speech recognition lacks. Every file goes to a `.part` file that a later attempt resumes, and it is
 * used only after its checksum matches: models and encoders are renamed into place, archives are unpacked into a
 * temporary folder that is then renamed, so a half-done setup is never used. Callers while a run is going share it,
 * whichever device started it.
 */
@Injectable()
export class InstallSpeechToolsUseCase {
  private readonly logger = new Logger(InstallSpeechToolsUseCase.name);
  private shared?: Promise<SpeechInstallOutcome>;
  private controller?: AbortController;
  private current?: SpeechInstallProgress;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly lock: SpeechToolsLockService,
    @Inject(ISpeechDownloaderPort) private readonly downloader: ISpeechDownloaderPort,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
  ) {}

  /** Never rejects. */
  execute(): Promise<SpeechInstallOutcome> {
    this.shared ??= this.begin();
    return this.shared;
  }

  /** The part being installed and how far the whole setup is; `undefined` while none runs. */
  progress(): SpeechInstallProgress | undefined {
    return this.current;
  }

  cancel(): void {
    this.controller?.abort();
  }

  /** Resolves when no run is going, which is at once when none is. */
  async whenIdle(): Promise<void> {
    await this.shared;
  }

  /** Called when the run starts, moves along or ends; returns the function that stops listening. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private begin(): Promise<SpeechInstallOutcome> {
    const controller = new AbortController();
    this.controller = controller;
    return this.attempt(controller.signal).finally(() => {
      this.shared = undefined;
      this.controller = undefined;
      this.current = undefined;
      this.notify();
    });
  }

  private async attempt(signal: AbortSignal): Promise<SpeechInstallOutcome> {
    try {
      const missing = this.parts.missing();
      const plan = missing.filter(item => item.available);
      if (plan.length === 0) {
        return missing.length === 0
          ? { ok: true }
          : { ok: false, cancelled: false, reason: 'Speech recognition is not offered for this system yet.' };
      }
      await this.ensureSpace(plan);
      const total = plan.reduce((sum, item) => sum + item.bytes, 0);
      let done = 0;
      for (const item of plan) {
        const base = done;
        this.report(item.part, base / total);
        await this.install(item.part, signal, fraction => this.report(item.part, (base + item.bytes * fraction) / total));
        done += item.bytes;
      }
      return { ok: true };
    } catch (error) {
      if (signal.aborted) {
        return { ok: false, cancelled: true, reason: 'The setup was cancelled.' };
      }
      if (error instanceof SpeechSetupError) {
        return { ok: false, cancelled: false, reason: error.message };
      }
      this.logger.error(`speech_install_failed: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, cancelled: false, reason: 'Speech recognition could not be installed.' };
    }
  }

  private async ensureSpace(plan: readonly { readonly part: SpeechPart; readonly bytes: number }[]): Promise<void> {
    await this.files.ensureDirectory(this.parts.speechDirectory());
    const needed = plan.reduce((sum, item) => sum + item.bytes * (ARCHIVE_PARTS.has(item.part) ? 2 : 1), MARGIN_BYTES);
    if (await this.files.freeBytes(this.parts.speechDirectory()) < needed) {
      throw new SpeechSetupError(`There is not enough free disk space: about ${megabytes(needed)} MB are needed.`);
    }
  }

  private report(part: SpeechPart, fraction: number): void {
    const progress = Math.min(1, Math.max(0, Math.round(fraction * 100) / 100));
    if (this.current?.part !== part || this.current.progress !== progress) {
      this.current = { part, progress };
      this.notify();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private install(part: SpeechPart, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    switch (part) {
      case 'tools':
        return this.installTools(signal, onFraction);
      case 'model':
        return this.installModel(signal, onFraction);
      case 'encoder':
        return this.installEncoder(signal, onFraction);
    }
  }

  private async installTools(signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const archive = this.catalog.toolsArchive()!;
    const downloads = this.fileSystem.joinPath(this.parts.speechDirectory(), 'downloads');
    const archivePath = this.fileSystem.joinPath(downloads, `${archive.url.split('/').pop()}.part`);
    await this.files.ensureDirectory(downloads);
    await this.fetchVerified(archive.url, archive.sha256, archivePath, signal, onFraction);
    await this.lock.assertUnlocked(signal);
    const unpacked = this.fileSystem.joinPath(this.parts.speechDirectory(), `.unpack-${randomUUID()}`);
    try {
      await this.unpack(archivePath, unpacked, signal);
      await this.files.remove(this.parts.binDirectory());
      await this.files.rename(this.fileSystem.joinPath(unpacked, 'bin'), this.parts.binDirectory());
    } finally {
      await this.files.remove(unpacked);
      await this.files.remove(archivePath);
    }
    if (!this.files.exists(this.parts.installedExecutable('whisper-cli')) || !this.files.exists(this.parts.installedExecutable('ffmpeg'))) {
      throw new SpeechSetupError('The downloaded speech tools were incomplete. Try again.');
    }
  }

  private async installModel(signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const url = modelUrl(this.parts.modelName());
    const checksum = await this.downloader.checksumOf(url, signal);
    const file = this.parts.downloadedModelFile();
    await this.files.ensureDirectory(this.parts.modelsDirectory());
    await this.fetchVerified(url, checksum, `${file}.part`, signal, onFraction);
    await this.files.rename(`${file}.part`, file);
  }

  private async installEncoder(signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const url = encoderUrl(this.parts.modelName());
    const checksum = await this.downloader.checksumOf(url, signal);
    const destination = this.parts.encoderDirectory();
    const archivePath = this.fileSystem.joinPath(this.parts.modelsDirectory(), `${basename(destination)}.zip.part`);
    await this.files.ensureDirectory(this.parts.modelsDirectory());
    await this.fetchVerified(url, checksum, archivePath, signal, onFraction);
    const unpacked = this.fileSystem.joinPath(this.parts.modelsDirectory(), `.encoder-${randomUUID()}`);
    try {
      await this.unpack(archivePath, unpacked, signal);
      await this.files.remove(destination);
      await this.files.rename(this.fileSystem.joinPath(unpacked, basename(destination)), destination);
    } finally {
      await this.files.remove(unpacked);
      await this.files.remove(archivePath);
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
    if (await this.files.sha256(partPath) !== checksum) {
      await this.files.remove(partPath);
      throw new SpeechSetupError('A downloaded file did not match what was expected, so it was discarded. Try again.');
    }
  }

  /** `tar` reads gzip and zip alike: it ships with macOS, Linux and Windows 10 and later. */
  private async unpack(archivePath: string, directory: string, signal: AbortSignal): Promise<void> {
    await this.files.ensureDirectory(directory);
    const result = await this.processRunner.run('tar', ['-xf', archivePath, '-C', directory], { signal });
    if (result.exitCode !== 0) {
      this.logger.warn(`speech_unpack_failed: ${result.output.trim().slice(-300)}`);
      throw new SpeechSetupError('The downloaded files could not be unpacked.');
    }
  }
}
