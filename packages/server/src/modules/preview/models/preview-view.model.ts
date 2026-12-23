import type { OfferedPreview } from '@agent-remote-control/protocol/preview';
import type { Refused } from '@agent-remote-control/protocol/server-message';

import type { PreviewState } from './preview-state.model.js';


/** A preview's state with the previews a person can open (`previewChoices`), none while it is not configured. */
export type PreviewView = PreviewState & {
  readonly configured: boolean;
  readonly previews: readonly OfferedPreview[];
};

export type PreviewOutcome =
  | { readonly ok: true; readonly view: PreviewView }
  | Refused;
