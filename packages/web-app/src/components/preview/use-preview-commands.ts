import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';

import { commandsOf, type Draft, editorReducer, type FieldPath, INITIAL_EDITOR } from './preview-commands-editor.js';


/**
 * The editor of the commands of the recorded preview of `project`: they are read while the connection is open, and
 * again whenever the preview of the project is recorded elsewhere (an agent, another page). A lost connection ends a
 * save with a failure.
 */
export function usePreviewCommands(project: string) {
  const { t } = useTranslation('preview');
  const { connection, status } = useConnection();
  const [state, dispatch] = useReducer(editorReducer, INITIAL_EDITOR);
  const [reads, setReads] = useState(0);
  const reading = useRef<string | null>(null);
  const writing = useRef<{ readonly requestId: string; readonly onSaved: () => void } | null>(null);

  useEffect(() => {
    if (status !== 'open') {
      return;
    }
    const requestId = randomId();
    reading.current = requestId;
    connection.send({ type: 'project.preview.get', requestId, project });
  }, [reads, connection, project, status]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'project.preview' && event.requestId === reading.current) {
      reading.current = null;
      dispatch({ type: 'loaded', recorded: { commands: event.commands, revision: event.revision } });
    } else if (event.type === 'project.preview.result' && event.requestId === reading.current && event.result.outcome === 'refused') {
      reading.current = null;
      dispatch({ type: 'loadFailed', message: serverText(event.result.reason, event.result) });
    } else if (event.type === 'project.preview.result' && event.requestId === writing.current?.requestId) {
      const { onSaved } = writing.current;
      writing.current = null;
      const { result } = event;
      switch (result.outcome) {
        case 'saved':
          dispatch({ type: 'saved' });
          onSaved();
          break;
        case 'invalid':
          dispatch({ type: 'invalid', issues: result.issues });
          break;
        case 'conflict':
          dispatch({ type: 'conflict', latest: { commands: result.commands, revision: result.revision } });
          break;
        case 'refused':
          dispatch({ type: 'failed', message: serverText(result.reason, result) });
          break;
      }
    } else if (event.type === 'preview.changed' && event.project === project && writing.current === null) {
      setReads(count => count + 1);
    }
  }), [connection, project]);

  useEffect(() => {
    if (status !== 'open' && writing.current !== null) {
      writing.current = null;
      dispatch({ type: 'failed', message: t('editor.connectionClosed') });
    }
  }, [status, t]);

  const edit = useCallback((path: FieldPath, value: string) => dispatch({ type: 'edited', path, value }), []);
  const adoptLatest = useCallback(() => dispatch({ type: 'adoptLatest' }), []);

  /** Sends `draft` at the revision it was read at; `onSaved` runs once the server saved it. */
  const save = useCallback((draft: Draft, onSaved: () => void) => {
    const requestId = randomId();
    writing.current = { requestId, onSaved };
    dispatch({ type: 'saving' });
    connection.send({ type: 'project.preview.save', requestId, project, revision: draft.revision, commands: commandsOf(draft) });
  }, [connection, project]);

  return { state, edit, adoptLatest, save };
}
