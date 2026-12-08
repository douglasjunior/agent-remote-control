import { messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import type { SpeechToolsArchive } from '../constants/speech-downloads.constant.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechCatalogService } from './speech-catalog.service.js';
import { SpeechDownloadService } from './speech-download.service.js';
import { SpeechPartsService } from './speech-parts.service.js';


/** An archive entry that would be written outside the folder it is unpacked into. */
const isUnsafeEntry = (entry: string): boolean =>
  /^([\\/]|[A-Za-z]:)/.test(entry) || entry.split(/[\\/]/).includes('..');

/**
 * Downloads the tools and CUDA archives to `DATA_DIR/speech/downloads`, and unpacks and swaps in any archive of the
 * setup. What an archive holds is unpacked into a temporary folder and only then moved into place, so a half-done
 * setup is never used.
 */
@Injectable()
export class SpeechArchiveService {
  private readonly logger = new Logger(SpeechArchiveService.name);

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly downloads: SpeechDownloadService,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly environment: ServerEnvironmentService,
  ) {}

  /** The `.part` file a tools or CUDA archive downloads to. */
  downloadPath(archive: SpeechToolsArchive): string {
    return this.fileSystem.joinPath(this.downloadsDirectory(), `${archive.url.split('/').pop()}.part`);
  }

  /** Downloads a tools or CUDA archive to its `.part` file and verifies it. */
  async download(archive: SpeechToolsArchive, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    await this.files.ensureDirectory(this.downloadsDirectory());
    await this.downloads.fetchVerified(archive.url, archive.sha256, this.downloadPath(archive), signal, onFraction);
  }

  /**
   * Unpacks the archive into a new folder `<prefix>-<uuid>` of `parent` and hands it to `use`, then deletes the folder and
   * the archive, whether `use` succeeded or not.
   */
  async unpackInto(
    archivePath: string,
    parent: string,
    prefix: string,
    signal: AbortSignal,
    use: (directory: string) => Promise<void>,
  ): Promise<void> {
    const directory = this.fileSystem.joinPath(parent, `${prefix}-${randomUUID()}`);
    try {
      await this.unpack(archivePath, directory, signal);
      await use(directory);
    } finally {
      await this.files.remove(directory);
      await this.files.remove(archivePath);
    }
  }

  /** Puts `source` where `destination` is, keeping what was there until the new one is in place and restoring it on failure. */
  async replace(source: string, destination: string): Promise<void> {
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

  private downloadsDirectory(): string {
    return this.fileSystem.joinPath(this.parts.speechDirectory(), 'downloads');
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
