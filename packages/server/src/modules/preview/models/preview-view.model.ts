import type { PreviewState } from './preview-state.model.js';


/** A preview's state with whether its project has recorded the command the mode runs. */
export type PreviewView = PreviewState & {
  readonly configured: boolean;
};

export type PreviewOutcome =
  | { readonly ok: true; readonly view: PreviewView }
  | { readonly ok: false; readonly error: string };
