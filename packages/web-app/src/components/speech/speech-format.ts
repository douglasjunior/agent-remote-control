import type { SpeechDevice, SpeechSetupState, SpeechStep } from '@agent-remote-control/protocol/speech';

import type { SpeechStatus } from '../../connection/connection-context.js';


const BYTES_PER_MB = 1_000_000;
const BYTES_PER_GB = 1_000_000_000;

/** `about 490 MB` to the nearest 10 MB, `about 1.5 GB` from a gigabyte on. */
export function formatDownloadSize(bytes: number): string {
  return bytes >= BYTES_PER_GB
    ? `about ${(bytes / BYTES_PER_GB).toFixed(1)} GB`
    : `about ${Math.max(10, Math.round(bytes / BYTES_PER_MB / 10) * 10)} MB`;
}

const STEP_LABELS: Readonly<Record<Exclude<SpeechStep, 'warmup'>, string>> = {
  tools: 'the speech tools',
  model: 'the speech model',
  encoder: 'the Apple Neural Engine model',
  cuda: 'the NVIDIA GPU files',
};

/** What the setup is doing, for the progress bar and the summary; the last step runs a test transcription, not a download. */
export function stepLabel(step: SpeechStep, platform: string): string {
  if (step === 'warmup') {
    return platform === 'darwin' ? 'Preparing speech recognition for this Mac' : 'Testing speech recognition';
  }
  return `Downloading ${STEP_LABELS[step]}`;
}

/** The device speech recognition runs on, in the words of Settings. */
export function deviceLabel(device: SpeechDevice): string {
  switch (device.kind) {
    case 'cpu':
      return 'the CPU';
    case 'vulkan':
      return `the GPU, ${device.name} (Vulkan)`;
    case 'cuda':
      return `the NVIDIA GPU, ${device.name}`;
    case 'metal':
      return 'the GPU (Metal)';
    case 'coreml':
      return 'the Apple Neural Engine (Core ML)';
  }
}

export const percentOf = (progress: number): number => Math.round(progress * 100);

type Missing = Extract<SpeechSetupState, { state: 'missing' }>;

/** The setup has something to download: a part whose download exists for this system. */
export function isInstallable(setup: SpeechSetupState): setup is Missing {
  return setup.state === 'missing' && setup.parts.some(part => part.available);
}

/** What the microphone asks first: it has nothing to ask while recognition is ready, off or has nothing to download here. */
export function needsSetup(speech: SpeechStatus | null): boolean {
  const setup = speech?.setup;
  return setup !== undefined && (isInstallable(setup) || setup.state === 'installing' || setup.state === 'failed');
}

/** The download size of what is available to install, in the words the dialog uses. */
export function installSize(setup: Missing): string {
  return formatDownloadSize(setup.parts.filter(part => part.available).reduce((sum, part) => sum + part.bytes, 0));
}
