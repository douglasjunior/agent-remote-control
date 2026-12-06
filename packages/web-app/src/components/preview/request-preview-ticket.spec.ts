import { FakeServerConnection } from '../../test/fake-server-connection.js';
import { ticketAnswer, ticketRequests } from '../../test/preview-ticket.js';

import { PreviewTicketRefusedError, requestPreviewTicket } from './request-preview-ticket.js';


describe('requestPreviewTicket', () => {
  it('should resolve with the answer to its own request and ignore the answer to another', async () => {
    const connection = new FakeServerConnection();
    const first = requestPreviewTicket(connection, { project: 'shop', host: 'arc.local' });
    const second = requestPreviewTicket(connection, { project: 'shop', host: 'arc.local' });
    const [one, two] = ticketRequests(connection);

    connection.emitEvent(ticketAnswer(connection, 'for-two', 5202, two));
    connection.emitEvent(ticketAnswer(connection, 'for-one', 5201, one));

    await expect(second).resolves.toEqual({ port: 5202, ticket: 'for-two' });
    await expect(first).resolves.toEqual({ port: 5201, ticket: 'for-one' });
  });

  it('should reject at once with the translated refusal addressed to its request', async () => {
    const connection = new FakeServerConnection();
    const pending = requestPreviewTicket(connection, { project: 'shop', host: 'arc.local' });
    const [request] = ticketRequests(connection);

    connection.emitEvent({ type: 'preview.refused', requestId: 'someone-else', project: 'shop', reason: 'Not mine' });
    connection.emitEvent({ type: 'preview.refused', requestId: request!.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' });

    await expect(pending).rejects.toBeInstanceOf(PreviewTicketRefusedError);
    await expect(pending).rejects.toThrow('This preview is not running');
  });

  it('should reject when the signal aborts', async () => {
    const connection = new FakeServerConnection();
    const controller = new AbortController();
    const pending = requestPreviewTicket(connection, { project: 'shop', host: 'arc.local' }, controller.signal);

    controller.abort();

    await expect(pending).rejects.toThrow('cancelled');
  });
});
