import type { PreviewCommands, ProjectPreviewIssue, RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';

import { type DocumentAction, type DocumentState, documentReducer, initialDocument } from './recorded-document-editor.js';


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

/** The editor of a project's preview commands: see `DocumentState`. */
export type EditorState = DocumentState<RecordedCommands, Draft, ProjectPreviewIssue>;

export type EditorAction =
  | DocumentAction<RecordedCommands, ProjectPreviewIssue>
  | { readonly type: 'edited'; readonly path: FieldPath; readonly value: string };

export const INITIAL_EDITOR: EditorState = initialDocument();

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  if (action.type === 'edited') {
    return state.draft === null ? state : { ...state, draft: withValue(state.draft, action.path, action.value), dirty: true };
  }
  return documentReducer(state, action, recorded => (recorded.commands === null || recorded.revision === null ? null : draftOf(recorded.commands, recorded.revision)));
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
