import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';

import type { FakeServerConnection } from './fake-server-connection.js';


type TicketRequest = Extract<ClientCommand, { type: 'preview.ticket' }>;

/** The `preview.ticket` commands the page sent, oldest first. */
export const ticketRequests = (connection: FakeServerConnection): TicketRequest[] =>
  connection.sent.filter((command): command is TicketRequest => command.type === 'preview.ticket');

/** Answers one `preview.ticket` request (the latest unless `request` is given) the way the server does. */
export function ticketAnswer(
  connection: FakeServerConnection,
  ticket: string,
  port: number,
  request: TicketRequest = ticketRequests(connection).at(-1)!,
): ServerEvent {
  return {
    type: 'preview.ticket',
    requestId: request.requestId,
    project: request.project,
    ...(request.task !== undefined && { task: request.task }),
    service: request.service,
    port,
    ticket,
  };
}
