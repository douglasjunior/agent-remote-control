import type { Refused } from '@agent-remote-control/protocol/server-message';

import type { PreviewState } from './preview-state.model.js';


/** A preview's state with the previews a person can open in its mode (`previewChoices`), none while it is not configured. */
export type PreviewView = PreviewState & {
  readonly configured: boolean;
  readonly previews: readonly string[];
};

export type PreviewOutcome =
  | { readonly ok: true; readonly view: PreviewView }
  | Refused;
