import type { PreviewState } from './preview-state.model.js';


/** A preview's state with the commands its project starts and builds with, `null` while none is set. */
export type PreviewView = PreviewState & {
  readonly devCommand: string | null;
  readonly buildCommand: string | null;
  readonly outputDir: string | null;
};

export type PreviewOutcome =
  | { readonly ok: true; readonly view: PreviewView }
  | { readonly ok: false; readonly error: string };
