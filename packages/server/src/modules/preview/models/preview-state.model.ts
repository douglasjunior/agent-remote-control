import type { PreviewMode, PreviewRunState, PreviewTask } from '@agent-remote-control/protocol/preview';


/** The preview of a folder in a mode: the folder, the project it belongs to, and what it is doing. */
export type PreviewState = {
  readonly folder: string;
  /** The project the folder belongs to, which names the preview for the channels. */
  readonly project: string;
  /** Set when the folder is the task folder of a conversation, not the project folder. */
  readonly task?: PreviewTask;
  readonly mode: PreviewMode;
  readonly run: PreviewRunState;
};
