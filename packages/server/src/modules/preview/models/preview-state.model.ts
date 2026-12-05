import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { PreviewMode, PreviewPhase, PreviewStopReason, PreviewTask } from '@agent-remote-control/protocol/preview';


export type PreviewStateBase = {
  readonly folder: string;
  /** The project the folder belongs to, which names the preview for the channels. */
  readonly project: string;
  /** Set when the folder is the task folder of a conversation, not the project folder. */
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  /** How many builds of a bundled preview finished; the page of the preview reloads when it changes. */
  readonly revision: number;
};

export type StoppedPreviewState = PreviewStateBase & { readonly status: 'stopped'; readonly reason: PreviewStopReason };

/** What a preview is doing now. A failure carries the step that failed, its error and the end of its output. */
export type PreviewState =
  | StoppedPreviewState
  | (PreviewStateBase & { readonly status: 'starting'; readonly phase: PreviewPhase })
  | (PreviewStateBase & { readonly status: 'running'; readonly proxyPort?: number })
  | (PreviewStateBase & {
    readonly status: 'failed';
    readonly phase: PreviewPhase;
    readonly error: string;
    /** The code and parameters the web app translates `error` from; absent for an error that is the output of a command. */
    readonly code?: string;
    readonly params?: MessageParams;
    readonly logs: readonly string[];
    /** Set when `logs` is the end of a longer output. */
    readonly logsCut: boolean;
  });
