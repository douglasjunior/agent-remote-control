import { Module } from '@nestjs/common';

import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { IRuntimeSettingsPort } from '../settings/ports/runtime-settings.port.js';
import { SettingsModule } from '../settings/settings.module.js';
import { StorageModule } from '../storage/storage.module.js';

import { HttpSpeechDownloaderAdapter } from './adapters/http-speech-downloader.adapter.js';
import { NodeSpeechFilesAdapter } from './adapters/node-speech-files.adapter.js';
import { NoopSpeechToTextAdapter } from './adapters/noop-speech-to-text.adapter.js';
import { WhisperCppAdapter } from './adapters/whisper-cpp.adapter.js';
import { ISpeechDownloaderPort } from './ports/speech-downloader.port.js';
import { ISpeechFilesPort } from './ports/speech-files.port.js';
import { ISpeechSetupPort } from './ports/speech-setup.port.js';
import { ISpeechToTextPort } from './ports/speech-to-text.port.js';
import { SpeechArchiveService } from './services/speech-archive.service.js';
import { SpeechCatalogService } from './services/speech-catalog.service.js';
import { SpeechCudaInstallService } from './services/speech-cuda-install.service.js';
import { SpeechDeviceService } from './services/speech-device.service.js';
import { SpeechDiskSpaceService } from './services/speech-disk-space.service.js';
import { SpeechDownloadService } from './services/speech-download.service.js';
import { SpeechEncoderInstallService } from './services/speech-encoder-install.service.js';
import { SpeechInstallRunService } from './services/speech-install-run.service.js';
import { SpeechModelInstallService } from './services/speech-model-install.service.js';
import { SpeechPartsService } from './services/speech-parts.service.js';
import { SpeechSetupService } from './services/speech-setup.service.js';
import { SpeechToolsInstallService } from './services/speech-tools-install.service.js';
import { SpeechToolsLockService } from './services/speech-tools-lock.service.js';
import { InstallSpeechToolsUseCase } from './use-cases/install-speech-tools.use-case.js';
import { RemoveSpeechToolsUseCase } from './use-cases/remove-speech-tools.use-case.js';
import { WarmUpSpeechUseCase } from './use-cases/warm-up-speech.use-case.js';


/**
 * Picks the adapter named by STT_PROVIDER, once, as the server starts; supporting a new provider means adding an entry
 * here and its name to the setting's schema.
 */
export function selectSpeechToTextProvider(providers: Readonly<Record<string, ISpeechToTextPort>>, name: string): ISpeechToTextPort {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unknown STT_PROVIDER "${name}". Supported: ${Object.keys(providers).join(', ')}.`);
  }
  return provider;
}

@Module({
  imports: [ChildProcessesModule, PathsModule, SettingsModule, StorageModule],
  providers: [
    { provide: ISpeechDownloaderPort, useClass: HttpSpeechDownloaderAdapter },
    { provide: ISpeechFilesPort, useClass: NodeSpeechFilesAdapter },
    SpeechCatalogService,
    SpeechPartsService,
    SpeechToolsLockService,
    SpeechDeviceService,
    SpeechInstallRunService,
    SpeechDiskSpaceService,
    SpeechDownloadService,
    SpeechArchiveService,
    SpeechToolsInstallService,
    SpeechModelInstallService,
    SpeechEncoderInstallService,
    SpeechCudaInstallService,
    WarmUpSpeechUseCase,
    InstallSpeechToolsUseCase,
    RemoveSpeechToolsUseCase,
    SpeechSetupService,
    { provide: ISpeechSetupPort, useExisting: SpeechSetupService },
    WhisperCppAdapter,
    NoopSpeechToTextAdapter,
    {
      provide: ISpeechToTextPort,
      useFactory: (whisperCpp: WhisperCppAdapter, none: NoopSpeechToTextAdapter, settings: IRuntimeSettingsPort) =>
        selectSpeechToTextProvider({ 'whisper-cpp': whisperCpp, none }, settings.get('STT_PROVIDER')),
      inject: [WhisperCppAdapter, NoopSpeechToTextAdapter, IRuntimeSettingsPort],
    },
  ],
  exports: [ISpeechToTextPort, ISpeechSetupPort, SpeechCatalogService, SpeechDeviceService],
})
export class SpeechToTextModule {}
