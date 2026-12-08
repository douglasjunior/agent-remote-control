import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ConnectionStatus, ConnectionTransport } from '../connection/server-connection.js';
import type { AppHost } from '../host/app-host.js';
import { HostProvider } from '../host/host-context.js';
import { fakeDesktopApi } from '../test/fake-desktop-api.js';
import { browserHost, desktopHost, hostedHost } from '../test/test-host.js';

import { ConnectionBadge } from './connection-badge.js';


function renderBadge(status: ConnectionStatus, transport: ConnectionTransport, host: AppHost = browserHost()) {
  render(<HostProvider host={host}><ConnectionBadge status={status} transport={transport} /></HostProvider>);
}


describe('ConnectionBadge', () => {
  it.each([
    ['websocket', 'WebSocket', /over a WebSocket/],
    ['webrtc', 'WebRTC, direct', /talk directly, peer to peer/],
    ['turn', 'WebRTC through a TURN relay', /a TURN relay forwards the messages/],
  ] as const)('should explain the %s transport on hover', async (transport, title, description) => {
    renderBadge('open', transport);

    await userEvent.hover(screen.getByRole('button', { name: `Connected over ${title}` }));

    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
  });

  it('should say the desktop window talks to the server of this computer', async () => {
    renderBadge('open', 'websocket', desktopHost(fakeDesktopApi()));

    await userEvent.hover(screen.getByRole('button', { name: 'Connected over WebSocket' }));

    expect(await screen.findByText(/This window talks over a WebSocket to the ARC server that runs on this computer/)).toBeInTheDocument();
  });

  it.each(['webrtc', 'turn'] as const)('should link a %s connection of the hosted web app to the list of computers', async (transport) => {
    renderBadge('open', transport, hostedHost());

    await userEvent.click(screen.getByRole('button'));

    expect(await screen.findByRole('link', { name: 'All your computers' })).toHaveAttribute('href', '/');
  });

  it('should leave the list of computers out of a page its server serves', async () => {
    renderBadge('open', 'websocket');

    await userEvent.click(screen.getByRole('button'));

    expect(await screen.findByText('WebSocket')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All your computers' })).not.toBeInTheDocument();
  });

  it.each([
    ['starting', 'Starting'],
    ['connecting', 'Connecting'],
    ['closed', 'Disconnected'],
    ['unauthorized', 'Unauthorized'],
  ] as const)('should show the %s status', (status, label) => {
    renderBadge(status, 'websocket');

    expect(screen.getByRole('button')).toHaveTextContent(label);
  });

  it.each([
    ['incompatible', 'Incompatible', /cannot talk to\. Update the server/],
    ['untrusted', 'Untrusted', /presented a certificate other than the one in your link/],
  ] as const)('should explain why a %s host is refused', async (status, label, note) => {
    renderBadge(status, 'webrtc', hostedHost());

    await userEvent.click(screen.getByRole('button', { name: `${label} over WebRTC, direct` }));

    expect(await screen.findByText(note)).toBeInTheDocument();
  });
});
