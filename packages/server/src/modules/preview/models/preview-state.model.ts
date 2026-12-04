import type { PreviewMode, PreviewPhase, PreviewStatus, PreviewTask } from '@agent-remote-control/protocol/preview';


/** What a preview is doing now. `proxyPort` is set while a dev preview runs; `error` and the last `logs` when it failed. */
export type PreviewState = {
  readonly folder: string;
  /** The project the folder belongs to, which names the preview for the channels. */
  readonly project: string;
  /** Set when the folder is the task folder of a conversation, not the project folder. */
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  readonly status: PreviewStatus;
  readonly phase?: PreviewPhase;
  readonly proxyPort?: number;
  /** How many builds of a bundled preview finished; the page of the preview reloads when it changes. */
  readonly revision: number;
  readonly error?: string;
  readonly logs?: readonly string[];
};
