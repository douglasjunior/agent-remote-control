import type { SpeechDevice, SpeechSetupState, SpeechStep } from '@agent-remote-control/protocol/speech';

import type { SpeechStatus } from '../../connection/connection-context.js';
import { i18n } from '../../i18n/i18n.js';


const BYTES_PER_MB = 1_000_000;
const BYTES_PER_GB = 1_000_000_000;

const ns = { ns: 'settings' } as const;

/** `about 490 MB` to the nearest 10 MB, `about 1.5 GB` from a gigabyte on. */
export function formatDownloadSize(bytes: number): string {
  return bytes >= BYTES_PER_GB
    ? i18n.t('speech.sizeGb', { ...ns, size: (bytes / BYTES_PER_GB).toFixed(1) })
    : i18n.t('speech.sizeMb', { ...ns, size: Math.max(10, Math.round(bytes / BYTES_PER_MB / 10) * 10) });
}

/** What the setup is doing, for the progress bar and the summary; the last step runs a test transcription, not a download. */
export function stepLabel(step: SpeechStep, platform: string): string {
  switch (step) {
    case 'warmup':
      return platform === 'darwin' ? i18n.t('speech.step.warmupMac', ns) : i18n.t('speech.step.warmup', ns);
    case 'tools':
      return i18n.t('speech.step.tools', ns);
    case 'model':
      return i18n.t('speech.step.model', ns);
    case 'encoder':
      return i18n.t('speech.step.encoder', ns);
    case 'cuda':
      return i18n.t('speech.step.cuda', ns);
  }
}

/** The device speech recognition runs on, in the words of Settings. */
export function deviceLabel(device: SpeechDevice): string {
  switch (device.kind) {
    case 'cpu':
      return i18n.t('speech.device.cpu', ns);
    case 'vulkan':
      return i18n.t('speech.device.vulkan', { ...ns, name: device.name });
    case 'cuda':
      return i18n.t('speech.device.cuda', { ...ns, name: device.name });
    case 'metal':
      return i18n.t('speech.device.metal', ns);
    case 'coreml':
      return i18n.t('speech.device.coreml', ns);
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
