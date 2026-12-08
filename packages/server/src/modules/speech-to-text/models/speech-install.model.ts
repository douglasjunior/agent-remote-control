import type { CodedFields } from '@agent-remote-control/protocol/message-text';
import type { MessageCode } from '@agent-remote-control/protocol/server-message';
import type { SpeechPart, SpeechStep } from '@agent-remote-control/protocol/speech';


export type SpeechInstallOutcome =
  | { readonly ok: true }
  | ({ readonly ok: false; readonly cancelled: boolean; readonly reason: string; readonly stage?: 'warmup' } & CodedFields<MessageCode>);

export type SpeechInstallProgress = { readonly part: SpeechStep; readonly progress: number };

/** Moves the progress of the run to `step`, `fraction` (0 to 1) of the whole setup done. */
export type SpeechInstallReport = (step: SpeechStep, fraction: number) => void;

/** A part the run will install: its download size, where it goes and whether it is unpacked. */
export type SpeechDownload = {
  readonly part: SpeechPart;
  readonly bytes: number;
  readonly downloadPath: string;
  readonly directory: string;
  readonly unpacked: boolean;
};

/** Installs one part of the setup. */
export interface SpeechPartInstaller {
  /** Archives take room twice: the download and what is unpacked from it. */
  readonly unpacks: boolean;
  /** The `.part` file the part downloads to, whose bytes a later attempt does not download again. */
  downloadPath(model: string): string;
  /** The folder the part is installed in, whose volume must hold it. */
  directory(): string;
  install(model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void>;
}
