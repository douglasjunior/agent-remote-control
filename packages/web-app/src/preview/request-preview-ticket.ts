import { previewTicketUrl, type PreviewTask } from '@agent-remote-control/protocol/preview';

import type { IServerConnection } from '../connection/server-connection.js';
import { i18n } from '../i18n/i18n.js';
import { serverText } from '../i18n/server-message.js';
import { randomId } from '../lib/random-id.js';

/** Shorter than the server's ticket lifetime, so a ticket that arrives is still valid when the page redeems it. */
const TICKET_TIMEOUT_MS = 10_000;

export type TicketRequest = {
  readonly project: string;
  readonly task?: PreviewTask;
  /** The web service whose page the ticket opens. */
  readonly service: string;
  readonly host: string;
};

export type IssuedPreviewTicket = {
  readonly port: number;
  readonly ticket: string;
};

/** No answer arrived in time; the message is the text for the person, already translated. */
export class PreviewTicketTimeoutError extends Error {}

/** The server refused the ticket request; the message is the text for the person, already translated. */
export class PreviewTicketRefusedError extends Error {}

/**
 * Asks the server for a single-use ticket of the preview proxy and resolves with the one answered to this request.
 * Rejects with a `PreviewTicketRefusedError` when the server refuses the request, with a `PreviewTicketTimeoutError`
 * when no answer arrives in time, and with a plain error when `signal` aborts.
 */
export function requestPreviewTicket(
  connection: IServerConnection,
  { project, task, service, host }: TicketRequest,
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
    const timer = setTimeout(() => finish(() => reject(new PreviewTicketTimeoutError(i18n.t('proxy.ticketTimeout', { ns: 'preview' })))), TICKET_TIMEOUT_MS);
    signal?.addEventListener('abort', abort);
    connection.send({ type: 'preview.ticket', requestId, project, ...(task !== undefined && { task }), service, host });
  });
}

/** The proxy is plain HTTP on a port of the server's host (`AppHost.serverHostname`), which a page served over https cannot frame. */
export function previewProxyOrigin(host: string, port: number): string {
  return `http://${host}:${port}`;
}

/** The address that makes the proxy redeem `ticket`, which was issued for `host`, and then show `path`. */
export function previewTicketAddress(host: string, { port, ticket }: IssuedPreviewTicket, path: string): string {
  return previewTicketUrl(previewProxyOrigin(host, port), ticket, path);
}
