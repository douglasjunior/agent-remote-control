/** A recorded document at a revision: the revision is `null` while none is recorded. */
export type RecordedDocument = { readonly revision: string | null };

/**
 * The editor of a document recorded on the server (a project's preview commands, its variables): what the draft
 * started from (`base`, `null` while it loads), the draft and whether it was edited, newer content the edits keep from
 * being loaded (`latest`), and how loading or the last save went. `Issue` is a rule a save breaks.
 */
export type DocumentState<Recorded extends RecordedDocument, Draft, Issue> = {
  readonly base: Recorded | null;
  readonly draft: Draft | null;
  readonly dirty: boolean;
  readonly latest: Recorded | null;
  readonly loadFailure: string | null;
  readonly saving: boolean;
  readonly problem: { readonly kind: 'invalid'; readonly issues: readonly Issue[] } | { readonly kind: 'failed'; readonly message: string } | null;
};

/** What every editor of a recorded document does, whatever its draft holds. */
export type DocumentAction<Recorded extends RecordedDocument, Issue> =
  | { readonly type: 'loaded'; readonly recorded: Recorded }
  | { readonly type: 'loadFailed'; readonly message: string }
  | { readonly type: 'saving' }
  | { readonly type: 'saved' }
  | { readonly type: 'invalid'; readonly issues: readonly Issue[] }
  | { readonly type: 'conflict'; readonly latest: Recorded }
  | { readonly type: 'failed'; readonly message: string }
  | { readonly type: 'adoptLatest' };

export function initialDocument<Recorded extends RecordedDocument, Draft, Issue>(): DocumentState<Recorded, Draft, Issue> {
  return { base: null, draft: null, dirty: false, latest: null, loadFailure: null, saving: false, problem: null };
}

/**
 * Content read while nothing was edited becomes the draft; read over edits at another revision, it waits as `latest`
 * until the person loads it, which drops the edits. A conflict answers newer content the same way. `draftOf` makes the
 * draft of a recorded document, `null` when there is none to edit.
 */
export function documentReducer<Recorded extends RecordedDocument, Draft, Issue>(
  state: DocumentState<Recorded, Draft, Issue>,
  action: DocumentAction<Recorded, Issue>,
  draftOf: (recorded: Recorded) => Draft | null,
): DocumentState<Recorded, Draft, Issue> {
  const adopt = (recorded: Recorded): DocumentState<Recorded, Draft, Issue> => ({
    ...state,
    base: recorded,
    draft: draftOf(recorded),
    dirty: false,
    latest: null,
    loadFailure: null,
    problem: null,
  });
  switch (action.type) {
    case 'loaded':
      if (!state.dirty) {
        return adopt(action.recorded);
      }
      return { ...state, loadFailure: null, latest: action.recorded.revision === state.base?.revision ? null : action.recorded };
    case 'loadFailed':
      return { ...state, loadFailure: action.message };
    case 'saving':
      return { ...state, saving: true, problem: null };
    case 'saved':
      return { ...state, saving: false };
    case 'invalid':
      return { ...state, saving: false, problem: { kind: 'invalid', issues: action.issues } };
    case 'conflict':
      return { ...state, saving: false, latest: action.latest };
    case 'failed':
      return { ...state, saving: false, problem: { kind: 'failed', message: action.message } };
    case 'adoptLatest':
      return state.latest === null ? state : adopt(state.latest);
  }
}
