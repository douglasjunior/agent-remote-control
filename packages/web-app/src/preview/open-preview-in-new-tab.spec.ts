import { FakeServerConnection } from '../test/fake-server-connection.js';
import { ticketAnswer, ticketRequests } from '../test/preview-ticket.js';

import { openPreviewInNewTab } from './open-preview-in-new-tab.js';


const fakePopup = () => ({ opener: {} as unknown, location: { href: '' }, close: rs.fn() });

describe('openPreviewInNewTab', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should open the blank window in the call and send it to the ticket address', async () => {
    const popup = fakePopup();
    const open = rs.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const connection = new FakeServerConnection();

    const opening = openPreviewInNewTab(connection, { project: 'shop', service: 'web', host: 'arc.local' }, '/orders?page=2#top');

    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(popup.opener).toBeNull();
    connection.emitEvent(ticketAnswer(connection, 'fresh', 5201));
    await opening;
    expect(popup.location.href).toBe('http://arc.local:5201/orders?page=2&__arc_ticket=fresh#top');
    expect(popup.close).not.toHaveBeenCalled();
  });

  it('should open the ticket address on its own when the window is denied, as the desktop app does', async () => {
    const open = rs.spyOn(window, 'open').mockReturnValue(null);
    const connection = new FakeServerConnection();

    const opening = openPreviewInNewTab(connection, { project: 'shop', service: 'web', host: '127.0.0.1' }, '/');
    connection.emitEvent(ticketAnswer(connection, 'fresh', 5201));
    await opening;

    expect(open).toHaveBeenLastCalledWith('http://127.0.0.1:5201/?__arc_ticket=fresh', '_blank', 'noopener');
  });

  it('should close the blank window and reject with the reason when the ticket is refused', async () => {
    const popup = fakePopup();
    rs.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    const connection = new FakeServerConnection();

    const opening = openPreviewInNewTab(connection, { project: 'shop', service: 'web', host: 'arc.local' }, '/');
    const [request] = ticketRequests(connection);
    connection.emitEvent({ type: 'preview.refused', requestId: request!.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' });

    await expect(opening).rejects.toThrow('This preview is not running');
    expect(popup.close).toHaveBeenCalled();
    expect(popup.location.href).toBe('');
  });

  it('should reject without a window to close when the ticket is refused and the window was denied', async () => {
    rs.spyOn(window, 'open').mockReturnValue(null);
    const connection = new FakeServerConnection();

    const opening = openPreviewInNewTab(connection, { project: 'shop', service: 'web', host: 'arc.local' }, '/');
    const [request] = ticketRequests(connection);
    connection.emitEvent({ type: 'preview.refused', requestId: request!.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' });

    await expect(opening).rejects.toThrow('This preview is not running');
  });
});
