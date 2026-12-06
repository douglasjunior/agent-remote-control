import type { PreviewTask } from '@agent-remote-control/protocol/preview';

import type { IServerConnection } from '../../connection/server-connection.js';
import { serverText } from '../../i18n/server-message.js';
import { randomId } from '../../lib/random-id.js';

/** Shorter than the server's ticket lifetime, so a ticket that arrives is still valid when the page redeems it. */
const TICKET_TIMEOUT_MS = 10_000;

type TicketRequest = {
  readonly project: string;
  readonly task?: PreviewTask;
  readonly host: string;
};

export type IssuedPreviewTicket = {
  readonly port: number;
  readonly ticket: string;
};

/** The server refused the ticket request; the message is the text for the person, already translated. */
export class PreviewTicketRefusedError extends Error {}

/**
 * Asks the server for a single-use ticket of the preview proxy and resolves with the one answered to this request.
 * Rejects with a `PreviewTicketRefusedError` when the server refuses the request, and with another error when no answer
 * arrives in time or when `signal` aborts.
 */
export function requestPreviewTicket(
  connection: IServerConnection,
  { project, task, host }: TicketRequest,
  signal?: AbortSignal,
): Promise<IssuedPreviewTicket> {
  return new Promise((resolve, reject) => {
    const requestId = randomId();
    const finish = (settle: () => void) => {
      unsubscribe();
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      settle();
    };
    const abort = () => finish(() => reject(new Error('The ticket request was cancelled')));
    const unsubscribe = connection.onEvent((event) => {
      if (event.type === 'preview.ticket' && event.requestId === requestId) {
        finish(() => resolve({ port: event.port, ticket: event.ticket }));
      } else if (event.type === 'preview.refused' && event.requestId === requestId) {
        finish(() => reject(new PreviewTicketRefusedError(serverText(event.reason, event))));
      }
    });
    const timer = setTimeout(() => finish(() => reject(new Error('The preview did not answer with a ticket'))), TICKET_TIMEOUT_MS);
    signal?.addEventListener('abort', abort);
    connection.send({ type: 'preview.ticket', requestId, project, ...(task !== undefined && { task }), host });
  });
}
