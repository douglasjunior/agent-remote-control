import type { ProjectPreviewIssue } from '@agent-remote-control/protocol/project-preview';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';

import { randomId } from '../../lib/random-id.js';

import { commandsOf, type Draft, editorReducer, type EditorAction, type FieldPath, INITIAL_EDITOR, type RecordedCommands } from './preview-commands-editor.js';
import { type DocumentProtocol, useRecordedDocument } from './use-recorded-document.js';


const PROTOCOL: DocumentProtocol<RecordedCommands, ProjectPreviewIssue> = {
  read: (requestId, project) => ({ type: 'project.preview.get', requestId, project }),
  recordedIn: event => (event.type === 'project.preview' ? { requestId: event.requestId, recorded: { commands: event.commands, revision: event.revision } } : null),
  resultOf: (event) => {
    if (event.type !== 'project.preview.result') {
      return null;
    }
    const { result } = event;
    return {
      requestId: event.requestId,
      result: result.outcome === 'conflict' ? { outcome: 'conflict', latest: { commands: result.commands, revision: result.revision } } : result,
    };
  },
  changed: (event, project) => event.type === 'preview.changed' && event.project === project,
};

/**
 * The editor of the commands of the recorded preview of `project`: they are read while the connection is open, and
 * again whenever the preview of the project is recorded elsewhere (an agent, another page).
 */
export function usePreviewCommands(project: string) {
  const { t } = useTranslation('preview');
  const { state, dispatch, adoptLatest, send } = useRecordedDocument<RecordedCommands, Draft, ProjectPreviewIssue, EditorAction>(project, PROTOCOL, { reducer: editorReducer, initial: INITIAL_EDITOR }, t('editor.connectionClosed'));

  const edit = useCallback((path: FieldPath, value: string) => dispatch({ type: 'edited', path, value }), [dispatch]);

  /** Sends `draft` at the revision it was read at; `onSaved` runs once the server saved it. */
  const save = useCallback((draft: Draft, onSaved: () => void) => {
    send({ type: 'project.preview.save', requestId: randomId(), project, revision: draft.revision, commands: commandsOf(draft) }, onSaved);
  }, [send, project]);

  return { state, edit, adoptLatest, save };
}
