import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { dataDirectoryAt, serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import { SpeechArchiveService } from '../services/speech-archive.service.js';
import type { SpeechCatalogService } from '../services/speech-catalog.service.js';
import { SpeechCudaInstallService } from '../services/speech-cuda-install.service.js';
import { SpeechDiskSpaceService } from '../services/speech-disk-space.service.js';
import { SpeechDownloadService } from '../services/speech-download.service.js';
import { SpeechEncoderInstallService } from '../services/speech-encoder-install.service.js';
import { SpeechInstallRunService } from '../services/speech-install-run.service.js';
import { SpeechModelInstallService } from '../services/speech-model-install.service.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsInstallService } from '../services/speech-tools-install.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';
import { InstallSpeechToolsUseCase } from '../use-cases/install-speech-tools.use-case.js';
import { WarmUpSpeechUseCase } from '../use-cases/warm-up-speech.use-case.js';

import { speechCatalogOf } from './speech-catalog.fixture.js';
import { type SpeechDeviceHarness, speechDevicesOf } from './speech-device.fixture.js';
import { StubSpeechDownloader } from './stub-speech-downloader.js';
import { StubSpeechFiles } from './stub-speech-files.js';


export type SpeechInstallKit = {
  readonly settings: StubRuntimeSettings;
  readonly catalog: SpeechCatalogService;
  readonly harness: SpeechDeviceHarness;
  readonly parts: SpeechPartsService;
  readonly lock: SpeechToolsLockService;
  readonly runs: SpeechInstallRunService;
  readonly diskSpace: SpeechDiskSpaceService;
  readonly downloads: SpeechDownloadService;
  readonly archives: SpeechArchiveService;
  readonly tools: SpeechToolsInstallService;
  readonly model: SpeechModelInstallService;
  readonly encoder: SpeechEncoderInstallService;
  readonly cuda: SpeechCudaInstallService;
  readonly warmUp: WarmUpSpeechUseCase;
  readonly install: InstallSpeechToolsUseCase;
};

/** The install run of `DATA_DIR=/data` over the stubs a spec gives, with the real services in between. */
export function speechInstallOf(options: {
  readonly files: StubSpeechFiles;
  readonly downloader: StubSpeechDownloader;
  readonly runner: StubProcessRunner;
  readonly settings?: StubRuntimeSettings;
  readonly catalog?: SpeechCatalogService;
}): SpeechInstallKit {
  const { files, downloader, runner } = options;
  const catalog = options.catalog ?? speechCatalogOf();
  const settings = options.settings ?? new StubRuntimeSettings({ STT_MODEL: 'small' });
  const fileSystem = new StubFileSystem();
  const harness = speechDevicesOf({ catalog, files, runner, settings });
  const parts = new SpeechPartsService(files, fileSystem, settings, dataDirectoryAt('/data'), catalog);
  const lock = new SpeechToolsLockService(runner, catalog);
  const runs = new SpeechInstallRunService();
  const diskSpace = new SpeechDiskSpaceService(parts, files);
  const downloads = new SpeechDownloadService(downloader, files);
  const archives = new SpeechArchiveService(parts, catalog, downloads, files, fileSystem, runner, serverEnvironmentOf(3000));
  const tools = new SpeechToolsInstallService(parts, catalog, archives, lock, files, fileSystem);
  const model = new SpeechModelInstallService(parts, catalog, downloads, files);
  const encoder = new SpeechEncoderInstallService(parts, catalog, downloads, archives, files, fileSystem);
  const cuda = new SpeechCudaInstallService(parts, catalog, archives, lock, harness.devices, files, fileSystem);
  const warmUp = new WarmUpSpeechUseCase(parts, harness.devices, settings, files, fileSystem, runner);
  const install = new InstallSpeechToolsUseCase(parts, catalog, harness.devices, runs, diskSpace, warmUp, tools, model, encoder, cuda);
  return { settings, catalog, harness, parts, lock, runs, diskSpace, downloads, archives, tools, model, encoder, cuda, warmUp, install };
}
