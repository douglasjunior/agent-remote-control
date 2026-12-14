import type { PreviewCommands, ProjectPreviewIssue, RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';


/** The commands of a project's recorded preview at a revision, both `null` while none is recorded. */
export type RecordedCommands = { readonly commands: RecordedPreviewCommands | null; readonly revision: string | null };

/** The commands as the form holds them, a cleanup, preparation or build that is none as blank, and the revision they were read at. */
export type Draft = {
  readonly revision: string;
  readonly setup: readonly { readonly name: string; readonly command: string }[];
  readonly services: readonly { readonly name: string; readonly web: boolean; readonly command: string; readonly cleanupCommand: string; readonly prepareCommand: string; readonly buildCommand: string }[];
};

/** Where a command is in the preview: the path the server names its issues by. */
export type FieldPath = readonly ['setup', number, 'command'] | readonly ['services', number, 'command' | 'cleanupCommand' | 'prepareCommand' | 'buildCommand'];

/** A command of the form: where it is, what labels it (a step's name, or which command of a service) and its text. */
export type DraftField = {
  readonly key: string;
  readonly path: FieldPath;
  readonly label: { readonly kind: 'step'; readonly name: string } | { readonly kind: 'command' | 'cleanup' | 'prepare' | 'build' };
  readonly value: string;
};

/** The fields of the form: one per setup step, and the command, cleanup, preparation and, for a page, build of each service. */
export type DraftFields = {
  readonly setup: readonly DraftField[];
  readonly services: readonly { readonly name: string; readonly fields: readonly DraftField[] }[];
};

/**
 * The editor of a project's preview commands: the recorded commands the draft started from (`base`, `null` while they
 * load), the draft and whether it was edited, newer recorded commands the edits keep from being loaded (`latest`), and
 * how loading or the last save went.
 */
export type EditorState = {
  readonly base: RecordedCommands | null;
  readonly draft: Draft | null;
  readonly dirty: boolean;
  readonly latest: RecordedCommands | null;
  readonly loadFailure: string | null;
  readonly saving: boolean;
  readonly problem: { readonly kind: 'invalid'; readonly issues: readonly ProjectPreviewIssue[] } | { readonly kind: 'failed'; readonly message: string } | null;
};

export type EditorAction =
  | { readonly type: 'loaded'; readonly recorded: RecordedCommands }
  | { readonly type: 'loadFailed'; readonly message: string }
  | { readonly type: 'edited'; readonly path: FieldPath; readonly value: string }
  | { readonly type: 'saving' }
  | { readonly type: 'saved' }
  | { readonly type: 'invalid'; readonly issues: readonly ProjectPreviewIssue[] }
  | { readonly type: 'conflict'; readonly latest: RecordedCommands }
  | { readonly type: 'failed'; readonly message: string }
  | { readonly type: 'adoptLatest' };

export const INITIAL_EDITOR: EditorState = { base: null, draft: null, dirty: false, latest: null, loadFailure: null, saving: false, problem: null };

/**
 * Commands read while nothing was edited become the draft; read over edits at another revision, they wait as `latest`
 * until the person loads them, which drops the edits. A conflict answers newer commands the same way.
 */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'loaded':
      if (!state.dirty) {
        return adopt(state, action.recorded);
      }
      return { ...state, loadFailure: null, latest: action.recorded.revision === state.base?.revision ? null : action.recorded };
    case 'loadFailed':
      return { ...state, loadFailure: action.message };
    case 'edited':
      return state.draft === null ? state : { ...state, draft: withValue(state.draft, action.path, action.value), dirty: true };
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
      return state.latest === null ? state : adopt(state, state.latest);
  }
}

function adopt(state: EditorState, recorded: RecordedCommands): EditorState {
  return {
    ...state,
    base: recorded,
    draft: recorded.commands === null || recorded.revision === null ? null : draftOf(recorded.commands, recorded.revision),
    dirty: false,
    latest: null,
    loadFailure: null,
    problem: null,
  };
}

function draftOf(commands: RecordedPreviewCommands, revision: string): Draft {
  return {
    revision,
    setup: commands.setup.map(({ name, command }) => ({ name, command })),
    services: commands.services.map(service => ({ ...service, cleanupCommand: service.cleanupCommand ?? '', prepareCommand: service.prepareCommand ?? '', buildCommand: service.buildCommand ?? '' })),
  };
}

function withValue(draft: Draft, path: FieldPath, value: string): Draft {
  if (path[0] === 'setup') {
    return { ...draft, setup: draft.setup.map((step, index) => (index === path[1] ? { ...step, command: value } : step)) };
  }
  const [, at, field] = path;
  return { ...draft, services: draft.services.map((service, index) => (index === at ? { ...service, [field]: value } : service)) };
}

/** What the form sends: the server makes a blank cleanup, preparation or build none. */
export function commandsOf(draft: Draft): PreviewCommands {
  return {
    setup: draft.setup.map(({ name, command }) => ({ name, command })),
    services: draft.services.map(({ name, web, command, cleanupCommand, prepareCommand, buildCommand }) => ({ name, command, cleanupCommand, prepareCommand, buildCommand: web ? buildCommand : null })),
  };
}

export function draftFields(draft: Draft): DraftFields {
  const field = (path: FieldPath, label: DraftField['label'], value: string): DraftField => ({ key: path.join('.'), path, label, value });
  return {
    setup: draft.setup.map((step, index) => field(['setup', index, 'command'], { kind: 'step', name: step.name }, step.command)),
    services: draft.services.map((service, index) => ({
      name: service.name,
      fields: [
        field(['services', index, 'command'], { kind: 'command' }, service.command),
        field(['services', index, 'cleanupCommand'], { kind: 'cleanup' }, service.cleanupCommand),
        field(['services', index, 'prepareCommand'], { kind: 'prepare' }, service.prepareCommand),
        ...(service.web ? [field(['services', index, 'buildCommand'], { kind: 'build' }, service.buildCommand)] : []),
      ],
    })),
  };
}
