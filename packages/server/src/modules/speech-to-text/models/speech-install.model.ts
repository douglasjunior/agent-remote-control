import type { CodedFields } from '@agent-remote-control/protocol/message-text';
import type { MessageCode } from '@agent-remote-control/protocol/server-message';
import type { SpeechStep } from '@agent-remote-control/protocol/speech';


export type SpeechInstallOutcome =
  | { readonly ok: true }
  | ({ readonly ok: false; readonly cancelled: boolean; readonly reason: string; readonly stage?: 'warmup' } & CodedFields<MessageCode>);

export type SpeechInstallProgress = { readonly part: SpeechStep; readonly progress: number };

/** Moves the progress of the run to `step`, `fraction` (0 to 1) of the whole setup done. */
export type SpeechInstallReport = (step: SpeechStep, fraction: number) => void;

/** Installs one part of the setup. */
export interface SpeechPartInstaller {
  /** The `.part` file the part downloads to, whose bytes a later attempt does not download again. */
  downloadPath(model: string): string;
  install(model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void>;
}
