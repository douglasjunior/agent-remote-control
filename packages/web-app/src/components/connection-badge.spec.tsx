import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionBadge } from './connection-badge.js';


describe('ConnectionBadge', () => {
  it.each([
    ['websocket', 'WebSocket', /over a WebSocket/],
    ['webrtc', 'WebRTC, direct', /talk directly, peer to peer/],
    ['turn', 'WebRTC through a TURN relay', /a TURN relay forwards the messages/],
  ] as const)('should explain the %s transport on hover', async (transport, title, description) => {
    render(<ConnectionBadge status="open" transport={transport} />);

    await userEvent.hover(screen.getByRole('button', { name: `Connected over ${title}` }));

    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
  });

  it.each(['webrtc', 'turn'] as const)('should link a %s connection to the list of computers', async (transport) => {
    render(<ConnectionBadge status="open" transport={transport} />);

    await userEvent.click(screen.getByRole('button'));

    expect(await screen.findByRole('link', { name: 'All your computers' })).toHaveAttribute('href', '/');
  });

  it('should leave the list of computers out for the local WebSocket', async () => {
    render(<ConnectionBadge status="open" transport="websocket" />);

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
    render(<ConnectionBadge status={status} transport="websocket" />);

    expect(screen.getByRole('button')).toHaveTextContent(label);
  });

  it.each([
    ['incompatible', 'Incompatible', /cannot talk to\. Update the server/],
    ['untrusted', 'Untrusted', /presented a certificate other than the one in your link/],
  ] as const)('should explain why a %s host is refused', async (status, label, note) => {
    render(<ConnectionBadge status={status} transport="webrtc" />);

    await userEvent.click(screen.getByRole('button', { name: `${label} over WebRTC, direct` }));

    expect(await screen.findByText(note)).toBeInTheDocument();
  });
});
