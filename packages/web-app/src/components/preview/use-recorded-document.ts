import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { CodedFields } from '@agent-remote-control/protocol/message-text';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { type ActionDispatch, useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';

import { type DocumentAction, type DocumentState, type RecordedDocument } from './recorded-document-editor.js';


/** How a recorded document travels: the command that reads it and what each event says about it. */
export type DocumentProtocol<Recorded extends RecordedDocument, Issue> = {
  readonly read: (requestId: string, project: string) => ClientCommand;
  /** The document an answer to a read holds, or `null` for another event. */
  readonly recordedIn: (event: ServerEvent) => { readonly requestId: string; readonly recorded: Recorded } | null;
  /** What a result event says about a read or a save, or `null` for another event. */
  readonly resultOf: (event: ServerEvent) => { readonly requestId: string; readonly result: DocumentResult<Recorded, Issue> } | null;
  /** Whether the event says the project's document changed. */
  readonly changed: (event: ServerEvent, project: string) => boolean;
};

/** The answer to a save, or the refusal of a read. */
type DocumentResult<Recorded extends RecordedDocument, Issue> =
  | { readonly outcome: 'saved' }
  | { readonly outcome: 'invalid'; readonly issues: readonly Issue[] }
  | { readonly outcome: 'conflict'; readonly latest: Recorded }
  | ({ readonly outcome: 'refused'; readonly reason: string } & CodedFields);

/**
 * The editor of the document recorded for `project`: it is read while the connection is open, and again whenever it
 * changes elsewhere (an agent, another page) unless a save is waiting for its answer. A lost connection ends a save
 * with the failure `connectionClosed`. `send` sends a save command and runs `onSaved` once the server saved it.
 */
export function useRecordedDocument<Recorded extends RecordedDocument, Draft, Issue, Edit>(
  project: string,
  protocol: DocumentProtocol<Recorded, Issue>,
  editor: { readonly reducer: (state: DocumentState<Recorded, Draft, Issue>, action: DocumentAction<Recorded, Issue> | Edit) => DocumentState<Recorded, Draft, Issue>; readonly initial: DocumentState<Recorded, Draft, Issue> },
  connectionClosed: string,
) {
  const { connection, status } = useConnection();
  const [state, dispatch] = useReducer(editor.reducer, editor.initial);
  const [reads, setReads] = useState(0);
  const reading = useRef<string | null>(null);
  const writing = useRef<{ readonly requestId: string; readonly onSaved: () => void } | null>(null);
  const act: ActionDispatch<[DocumentAction<Recorded, Issue>]> = dispatch;

  useEffect(() => {
    if (status !== 'open') {
      return;
    }
    const requestId = randomId();
    reading.current = requestId;
    connection.send(protocol.read(requestId, project));
  }, [reads, connection, project, status, protocol]);

  useEffect(() => connection.onEvent((event) => {
    const answer = protocol.recordedIn(event);
    const outcome = protocol.resultOf(event);
    if (answer !== null && answer.requestId === reading.current) {
      reading.current = null;
      act({ type: 'loaded', recorded: answer.recorded });
    } else if (outcome !== null && outcome.requestId === reading.current && outcome.result.outcome === 'refused') {
      reading.current = null;
      act({ type: 'loadFailed', message: serverText(outcome.result.reason, outcome.result) });
    } else if (outcome !== null && outcome.requestId === writing.current?.requestId) {
      const { onSaved } = writing.current;
      writing.current = null;
      const { result } = outcome;
      switch (result.outcome) {
        case 'saved':
          act({ type: 'saved' });
          onSaved();
          break;
        case 'invalid':
          act({ type: 'invalid', issues: result.issues });
          break;
        case 'conflict':
          act({ type: 'conflict', latest: result.latest });
          break;
        case 'refused':
          act({ type: 'failed', message: serverText(result.reason, result) });
          break;
      }
    } else if (protocol.changed(event, project) && writing.current === null) {
      setReads(count => count + 1);
    }
  }), [connection, project, protocol, act]);

  useEffect(() => {
    if (status !== 'open' && writing.current !== null) {
      writing.current = null;
      act({ type: 'failed', message: connectionClosed });
    }
  }, [status, connectionClosed, act]);

  const adoptLatest = useCallback(() => act({ type: 'adoptLatest' }), [act]);

  const send = useCallback((command: ClientCommand & { readonly requestId: string }, onSaved: () => void) => {
    writing.current = { requestId: command.requestId, onSaved };
    act({ type: 'saving' });
    connection.send(command);
  }, [connection, act]);

  const reject = useCallback((issues: readonly Issue[]) => act({ type: 'invalid', issues }), [act]);

  return { state, dispatch, adoptLatest, send, reject };
}
