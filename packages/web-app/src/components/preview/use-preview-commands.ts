import type { PreviewCommands, ProjectPreviewIssue, RecordedPreviewCommands } from '@agent-remote-control/protocol/project-preview';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';


/** The recorded commands of a project's preview at a revision, both `null` while none is recorded. */
export type RecordedCommands = { readonly commands: RecordedPreviewCommands | null; readonly revision: string | null };

/** How the last save ended, unless it saved: the rules it broke, a newer preview it would have replaced, or why it was refused. */
export type SaveProblem =
  | { readonly kind: 'invalid'; readonly issues: readonly ProjectPreviewIssue[] }
  | { readonly kind: 'conflict'; readonly latest: RecordedCommands }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * The commands of the recorded preview of `project`, read while the connection is open, and saved at the
 * revision they were read: `load` reads them again, `adoptLatest` takes the ones a conflict answered as read, and
 * `changedElsewhere` turns true when the preview of the project is recorded again after they were read (an agent,
 * another page). A lost connection ends a save with a failure.
 */
export function usePreviewCommands(project: string) {
  const { t } = useTranslation('preview');
  const { connection, status } = useConnection();
  const [recorded, setRecorded] = useState<RecordedCommands | null>(null);
  const [loadFailure, setLoadFailure] = useState<string | null>(null);
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reading = useRef<string | null>(null);
  const writing = useRef<{ readonly requestId: string; readonly onSaved: () => void } | null>(null);

  useEffect(() => {
    if (status !== 'open') {
      return;
    }
    const requestId = randomId();
    reading.current = requestId;
    connection.send({ type: 'project.preview.get', requestId, project });
  }, [attempt, connection, project, status]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'project.preview' && event.requestId === reading.current) {
      reading.current = null;
      setRecorded({ commands: event.commands, revision: event.revision });
      setLoadFailure(null);
      setChangedElsewhere(false);
    } else if (event.type === 'project.preview.result' && event.requestId === reading.current && event.result.outcome === 'refused') {
      reading.current = null;
      setLoadFailure(serverText(event.result.reason, event.result));
    } else if (event.type === 'project.preview.result' && event.requestId === writing.current?.requestId) {
      const { onSaved } = writing.current;
      writing.current = null;
      setSaving(false);
      const { result } = event;
      if (result.outcome === 'saved') {
        onSaved();
      } else if (result.outcome === 'invalid') {
        setProblem({ kind: 'invalid', issues: result.issues });
      } else if (result.outcome === 'conflict') {
        setProblem({ kind: 'conflict', latest: { commands: result.commands, revision: result.revision } });
      } else {
        setProblem({ kind: 'failed', message: serverText(result.reason, result) });
      }
    } else if (event.type === 'preview.changed' && event.project === project && writing.current === null) {
      setChangedElsewhere(true);
    }
  }), [connection, project]);

  useEffect(() => {
    if (status !== 'open' && writing.current !== null) {
      writing.current = null;
      setSaving(false);
      setProblem({ kind: 'failed', message: t('editor.connectionClosed') });
    }
  }, [status, t]);

  const load = useCallback(() => {
    setProblem(null);
    setAttempt(count => count + 1);
  }, []);

  const adoptLatest = useCallback((latest: RecordedCommands) => {
    setRecorded(latest);
    setProblem(null);
  }, []);

  const save = useCallback((revision: string, commands: PreviewCommands, onSaved: () => void) => {
    const requestId = randomId();
    writing.current = { requestId, onSaved };
    setSaving(true);
    setProblem(null);
    connection.send({ type: 'project.preview.save', requestId, project, revision, commands });
  }, [connection, project]);

  return { recorded, loadFailure, changedElsewhere, saving, problem, load, adoptLatest, save };
}
