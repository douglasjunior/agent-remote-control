import type { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';
import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { StubFileSystem } from '../../storage/testing/stub-file-system.port.js';
import type { ISpeechFilesPort } from '../ports/speech-files.port.js';
import type { SpeechCatalogService } from '../services/speech-catalog.service.js';
import { SpeechDeviceService } from '../services/speech-device.service.js';

import { speechCatalogOf } from './speech-catalog.fixture.js';
import { StubSpeechFiles } from './stub-speech-files.js';


/** The device records live in `/data/speech/device.json`. */
export const DEVICE_RECORD_PATH = '/data/speech/device.json';

export type SpeechDeviceHarness = {
  readonly devices: SpeechDeviceService;
  readonly lockedFiles: InMemoryLockedFilesFake;
  readonly settings: StubRuntimeSettings;
  readonly files: StubSpeechFiles;
  readonly runner: StubProcessRunner;
};

/**
 * The device service over fakes; unless the spec brings its own runner, `nvidia-smi` answers with `nvidia` (a CSV line)
 * or fails when there is none.
 */
export function speechDevicesOf(options: {
  readonly device?: 'auto' | 'gpu' | 'cpu';
  /** Shared with the parts service of a spec that also reads `STT_MODEL`. */
  readonly settings?: StubRuntimeSettings;
  readonly nvidia?: string;
  readonly catalog?: SpeechCatalogService;
  readonly files?: ISpeechFilesPort & StubSpeechFiles;
  readonly runner?: IProcessRunnerPort & StubProcessRunner;
} = {}): SpeechDeviceHarness {
  const lockedFiles = new InMemoryLockedFilesFake();
  const settings = options.settings ?? new StubRuntimeSettings({ STT_DEVICE: options.device ?? 'auto' });
  const files = options.files ?? new StubSpeechFiles();
  const runner = options.runner ?? new StubProcessRunner();
  if (!options.runner) {
    runner.runResult = async command => (
      command === 'nvidia-smi' && options.nvidia !== undefined
        ? { exitCode: 0, output: `${options.nvidia}\n` }
        : { exitCode: command === 'nvidia-smi' ? 1 : 0, output: '' }
    );
  }
  const devices = new SpeechDeviceService(
    lockedFiles,
    new StubFileSystem(),
    runner,
    settings,
    files,
    dataDirectoryAt('/data'),
    options.catalog ?? speechCatalogOf(),
  );
  return { devices, lockedFiles, settings, files, runner };
}
