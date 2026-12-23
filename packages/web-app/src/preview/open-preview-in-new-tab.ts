import type { IServerConnection } from '../connection/server-connection.js';

import { previewTicketAddress, requestPreviewTicket, type TicketRequest } from './request-preview-ticket.js';


/**
 * Opens `path` of the preview in a new browser tab with a fresh single-use ticket, and rejects with the reason the ticket was not
 * issued. The blank window opens inside the click, which popup blockers allow, and the ticket then sets its address. The
 * desktop app denies the blank window and sends the final address to the system browser, so there the address opens on
 * its own.
 */
export async function openPreviewInNewTab(connection: IServerConnection, request: TicketRequest, path: string): Promise<void> {
  const popup = window.open('', '_blank');
  if (popup !== null) {
    popup.opener = null;
  }
  try {
    const url = previewTicketAddress(request.host, await requestPreviewTicket(connection, request), path);
    if (popup !== null) {
      popup.location.href = url;
    } else {
      window.open(url, '_blank', 'noopener');
    }
  } catch (error) {
    popup?.close();
    throw error;
  }
}
