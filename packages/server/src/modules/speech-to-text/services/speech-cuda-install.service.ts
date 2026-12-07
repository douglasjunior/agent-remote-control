import { messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import type { SpeechPartInstaller } from '../models/speech-install.model.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechArchiveService } from './speech-archive.service.js';
import { SpeechCatalogService } from './speech-catalog.service.js';
import { SpeechDeviceService } from './speech-device.service.js';
import { SpeechPartsService } from './speech-parts.service.js';
import { SpeechToolsLockService } from './speech-tools-lock.service.js';


/**
 * The `cuda` part. Its archive holds the backend and the CUDA runtime, which go beside the files of the tools archive.
 * The backend file is what `SpeechDeviceService.cuda()` looks for, so it is moved last: an interrupted move never reports
 * the backend installed without its runtime. Replacing the tools archive swaps `bin/` as a whole and so removes these
 * files; the device service then offers CUDA again.
 */
@Injectable()
export class SpeechCudaInstallService implements SpeechPartInstaller {
  readonly unpacks = true;

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly archives: SpeechArchiveService,
    private readonly lock: SpeechToolsLockService,
    private readonly devices: SpeechDeviceService,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
  ) {}

  downloadPath(): string {
    return this.archives.downloadPath(this.catalog.cudaArchive()!);
  }

  directory(): string {
    return this.parts.speechDirectory();
  }

  async install(_model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    await this.archives.download(this.catalog.cudaArchive()!, signal, onFraction);
    await this.lock.assertUnlocked(signal);
    await this.archives.unpackInto(this.downloadPath(), this.parts.speechDirectory(), '.unpack', signal, async (unpacked) => {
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
    });
    if (this.devices.cuda().state !== 'installed') {
      throw new SpeechSetupError(messageOf('speech.gpuFilesIncomplete'));
    }
  }
}
