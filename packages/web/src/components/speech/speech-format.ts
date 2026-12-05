import type { SpeechPart, SpeechSetupState } from '@agent-remote-control/protocol/speech';

import type { SpeechStatus } from '../../connection/connection-context.js';


const BYTES_PER_MB = 1_000_000;
const BYTES_PER_GB = 1_000_000_000;

/** `about 490 MB` to the nearest 10 MB, `about 1.5 GB` from a gigabyte on. */
export function formatDownloadSize(bytes: number): string {
  return bytes >= BYTES_PER_GB
    ? `about ${(bytes / BYTES_PER_GB).toFixed(1)} GB`
    : `about ${Math.max(10, Math.round(bytes / BYTES_PER_MB / 10) * 10)} MB`;
}

export const PART_LABELS: Readonly<Record<SpeechPart, string>> = {
  tools: 'the speech tools',
  model: 'the speech model',
  encoder: 'the Apple Neural Engine model',
};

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
