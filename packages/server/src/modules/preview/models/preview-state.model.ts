import type { PreviewStatus } from '@agent-remote-control/protocol/preview';


/** What a preview is doing now. `url` is set while it runs; `error` and the last `logs` when it failed. */
export type PreviewState = {
  readonly folder: string;
  /** The project the folder belongs to, which names the preview for the channels. */
  readonly project: string;
  readonly status: PreviewStatus;
  readonly url?: string;
  readonly error?: string;
  readonly logs?: readonly string[];
};
