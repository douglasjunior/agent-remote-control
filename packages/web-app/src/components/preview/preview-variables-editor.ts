import { hasValue, type ProjectVariableIssue, type ServiceVariables } from '@agent-remote-control/protocol/project-variables';

import { type DocumentAction, type DocumentState, documentReducer, initialDocument } from './recorded-document-editor.js';


/** The variables of the services of a project's recorded preview at a revision. */
export type RecordedVariables = { readonly services: readonly ServiceVariables[]; readonly revision: string };

/** A row of the form. The id is local to the form, so deleting a row keeps the others as they are. */
export type DraftRow = { readonly id: string; readonly key: string; readonly value: string };

/** The variables as the form holds them, and the revision they were read at. */
export type Draft = {
  readonly revision: string;
  readonly services: readonly { readonly service: string; readonly rows: readonly DraftRow[] }[];
};

/** The editor of a project's variables: see `DocumentState`. */
export type EditorState = DocumentState<RecordedVariables, Draft, ProjectVariableIssue>;

export type EditorAction =
  | DocumentAction<RecordedVariables, ProjectVariableIssue>
  | { readonly type: 'edited'; readonly service: number; readonly row: string; readonly field: 'key' | 'value'; readonly value: string }
  | { readonly type: 'rowAdded'; readonly service: number; readonly row: string }
  | { readonly type: 'rowRemoved'; readonly service: number; readonly row: string };

export const INITIAL_EDITOR: EditorState = initialDocument();

/** Changing a row clears the issues of the last save, which name rows by their place in what was sent. */
export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'edited':
      return changed(state, action.service, rows => rows.map(row => (row.id === action.row ? { ...row, [action.field]: action.value } : row)));
    case 'rowAdded':
      return changed(state, action.service, rows => [...rows, { id: action.row, key: '', value: '' }]);
    case 'rowRemoved':
      return changed(state, action.service, rows => rows.filter(row => row.id !== action.row));
    default:
      return documentReducer(state, action, recorded => draftOf(recorded.services, recorded.revision));
  }
}

function changed(state: EditorState, service: number, change: (rows: readonly DraftRow[]) => readonly DraftRow[]): EditorState {
  if (state.draft === null) {
    return state;
  }
  const services = state.draft.services.map((entry, index) => (index === service ? { ...entry, rows: change(entry.rows) } : entry));
  return { ...state, draft: { ...state.draft, services }, dirty: true, problem: state.problem?.kind === 'invalid' ? null : state.problem };
}

function draftOf(services: readonly ServiceVariables[], revision: string): Draft {
  return {
    revision,
    services: services.map(({ service, variables }, serviceIndex) => ({
      service,
      rows: variables.map(({ key, value }, rowIndex) => ({ id: `${revision}-${serviceIndex}-${rowIndex}`, key, value })),
    })),
  };
}

/** A row whose key and value are both blank is a row the person added and left; it is not sent. */
function isBlank(row: DraftRow): boolean {
  return row.key === '' && row.value === '';
}

/** What the form sends: every service with the rows that hold something. */
export function variablesOf(draft: Draft): ServiceVariables[] {
  return draft.services.map(({ service, rows }) => ({ service, variables: rows.filter(row => !isBlank(row)).map(({ key, value }) => ({ key, value })) }));
}

/** The ids of the rows `variablesOf` sends, in its order, to place an issue on the row it names. */
export function sentRowIds(draft: Draft): string[][] {
  return draft.services.map(({ rows }) => rows.filter(row => !isBlank(row)).map(row => row.id));
}

/** A key the person named and left without a value. */
export function lacksValue(row: DraftRow): boolean {
  return row.key !== '' && !hasValue(row.value);
}
