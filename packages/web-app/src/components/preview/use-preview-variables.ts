import type { ProjectVariableIssue } from '@agent-remote-control/protocol/project-variables';
import { saveCommandBytes, saveTooLargeIssue, variableIssues } from '@agent-remote-control/protocol/project-variables';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { randomId } from '../../lib/random-id.js';

import { type Draft, type EditorAction, editorReducer, INITIAL_EDITOR, type RecordedVariables, variablesOf } from './preview-variables-editor.js';
import { type DocumentProtocol, useRecordedDocument } from './use-recorded-document.js';


const PROTOCOL: DocumentProtocol<RecordedVariables, ProjectVariableIssue> = {
  read: (requestId, project) => ({ type: 'project.variables.get', requestId, project }),
  recordedIn: event => (event.type === 'project.variables' ? { requestId: event.requestId, recorded: { services: event.services, revision: event.revision } } : null),
  resultOf: (event) => {
    if (event.type !== 'project.variables.result') {
      return null;
    }
    const { result } = event;
    return {
      requestId: event.requestId,
      result: result.outcome === 'conflict' ? { outcome: 'conflict', latest: { services: result.services, revision: result.revision } } : result,
    };
  },
  changed: (event, project) => event.type === 'project.variables.changed' && event.project === project,
};

/**
 * The editor of the variables of the recorded preview of `project`. The rules are checked here, on the exact command a
 * save would send, before anything is sent. The values live in this hook's state and go with the dialog that uses it.
 */
export function usePreviewVariables(project: string) {
  const { t } = useTranslation('preview');
  const { state, dispatch, adoptLatest, send, reject } = useRecordedDocument<RecordedVariables, Draft, ProjectVariableIssue, EditorAction>(project, PROTOCOL, { reducer: editorReducer, initial: INITIAL_EDITOR }, t('variables.connectionClosed'));

  const edit = useCallback((service: number, row: string, field: 'key' | 'value', value: string) => dispatch({ type: 'edited', service, row, field, value }), [dispatch]);
  const addRow = useCallback((service: number) => dispatch({ type: 'rowAdded', service, row: randomId() }), [dispatch]);
  const removeRow = useCallback((service: number, row: string) => dispatch({ type: 'rowRemoved', service, row }), [dispatch]);

  /** Sends `draft` at the revision it was read at when it breaks no rule; `onSaved` runs once the server saved it. */
  const save = useCallback((draft: Draft, onSaved: () => void) => {
    const services = variablesOf(draft);
    const command = { type: 'project.variables.save', requestId: randomId(), project, revision: draft.revision, services } as const;
    const issues: ProjectVariableIssue[] = variableIssues(services);
    const tooLarge = saveTooLargeIssue(saveCommandBytes(command));
    if (tooLarge !== null) {
      issues.push(tooLarge);
    }
    if (issues.length > 0) {
      reject(issues);
      return;
    }
    send(command, onSaved);
  }, [send, reject, project]);

  return { state, edit, addRow, removeRow, adoptLatest, save };
}
