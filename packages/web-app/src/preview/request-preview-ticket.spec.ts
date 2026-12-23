import { FakeServerConnection } from '../test/fake-server-connection.js';
import { ticketAnswer, ticketRequests } from '../test/preview-ticket.js';

import { previewProxyOrigin, previewTicketAddress, PreviewTicketRefusedError, PreviewTicketTimeoutError, requestPreviewTicket } from './request-preview-ticket.js';


describe('requestPreviewTicket', () => {
  it('should resolve with the answer to its own request and ignore the answer to another', async () => {
    const connection = new FakeServerConnection();
    const first = requestPreviewTicket(connection, { project: 'shop', service: 'web', host: 'arc.local' });
    const second = requestPreviewTicket(connection, { project: 'shop', service: 'web', host: 'arc.local' });
    const [one, two] = ticketRequests(connection);

    connection.emitEvent(ticketAnswer(connection, 'for-two', 5202, two));
    connection.emitEvent(ticketAnswer(connection, 'for-one', 5201, one));

    await expect(second).resolves.toEqual({ port: 5202, ticket: 'for-two' });
    await expect(first).resolves.toEqual({ port: 5201, ticket: 'for-one' });
  });

  it('should reject at once with the translated refusal addressed to its request', async () => {
    const connection = new FakeServerConnection();
    const pending = requestPreviewTicket(connection, { project: 'shop', service: 'web', host: 'arc.local' });
    const [request] = ticketRequests(connection);

    connection.emitEvent({ type: 'preview.refused', requestId: 'someone-else', project: 'shop', reason: 'Not mine' });
    connection.emitEvent({ type: 'preview.refused', requestId: request!.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' });

    await expect(pending).rejects.toBeInstanceOf(PreviewTicketRefusedError);
    await expect(pending).rejects.toThrow('This preview is not running');
  });

  it('should reject when the signal aborts', async () => {
    const connection = new FakeServerConnection();
    const controller = new AbortController();
    const pending = requestPreviewTicket(connection, { project: 'shop', service: 'web', host: 'arc.local' }, controller.signal);

    controller.abort();

    await expect(pending).rejects.toThrow('cancelled');
  });

  it('should reject with a translated timeout when no answer arrives', async () => {
    const connection = new FakeServerConnection();
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const pending = requestPreviewTicket(connection, { project: 'shop', service: 'web', host: 'arc.local' });
      const rejection = expect(pending).rejects.toBeInstanceOf(PreviewTicketTimeoutError);

      await rs.advanceTimersByTimeAsync(10_000);

      await rejection;
      await expect(pending).rejects.toThrow('The preview did not answer. Try again.');
    } finally {
      rs.useRealTimers();
    }
  });
});

describe('preview proxy addresses', () => {
  it('should address the proxy over plain HTTP on the host of the page', () => {
    expect(previewProxyOrigin('arc.local', 5201)).toBe('http://arc.local:5201');
    expect(previewTicketAddress('[::1]', { port: 5201, ticket: 'a b' }, '/')).toBe('http://[::1]:5201/?__arc_ticket=a%20b');
    expect(previewTicketAddress('arc.local', { port: 5201, ticket: 't' }, '/a?q=1#top')).toBe('http://arc.local:5201/a?q=1&__arc_ticket=t#top');
  });
});
