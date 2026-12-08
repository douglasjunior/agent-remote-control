import type { SettingView } from '@agent-remote-control/protocol/settings';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { stubClipboard } from '../../test/clipboard.js';
import { renderApp } from '../../test/render-app.js';
import { stubWideHub } from '../../test/wide-hub.js';


const LINK = 'https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret';
const REMOTE: SettingView = { key: 'REMOTE_ENABLED', group: 'remote', apply: 'live', envOnly: false, source: 'saved', kind: 'boolean', value: true, defaultValue: false };

stubWideHub();

function openNetwork() {
  const app = renderApp('/settings/network');
  act(() => app.connection.emitEvent({ type: 'settings', settings: [REMOTE] }));
  return app;
}

describe('RemotePairing', () => {
  it('should ask for the link once connected and follow the links the host sends after', () => {
    const { connection } = openNetwork();

    expect(connection.sent.filter(command => command.type === 'remote.link.get')).toHaveLength(1);
    act(() => connection.emitEvent({ type: 'settings', settings: [{ ...REMOTE, value: false }] }));
    act(() => connection.emitEvent({ type: 'remote.link', link: null }));
    expect(screen.getByText(/turn remote access on and choose a signaling server above/)).toBeInTheDocument();
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    expect(screen.getByRole('button', { name: 'Show QR code' })).toBeInTheDocument();
    expect(connection.sent.filter(command => command.type === 'remote.link.get')).toHaveLength(1);
  });

  it('should show nothing until the host answers', () => {
    openNetwork();

    expect(screen.queryByRole('button', { name: 'Show QR code' })).not.toBeInTheDocument();
    expect(screen.queryByText(/turn remote access on/)).not.toBeInTheDocument();
  });

  it('should explain what is missing while the host has no link', () => {
    const { connection } = openNetwork();
    act(() => connection.emitEvent({ type: 'remote.link', link: null }));

    expect(screen.getByText(/turn remote access on and choose a signaling server above/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show QR code' })).not.toBeInTheDocument();
  });

  it('should keep the QR code hidden until asked, then draw the link in the page', async () => {
    const user = userEvent.setup();
    const { connection } = openNetwork();
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    expect(screen.queryByRole('img', { name: 'QR code with the link to this server' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show QR code' }));

    expect(screen.getByRole('img', { name: 'QR code with the link to this server' }).querySelector('path')).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Hide QR code' }));
    expect(screen.queryByRole('img', { name: 'QR code with the link to this server' })).not.toBeInTheDocument();
  });

  it('should copy the link', async () => {
    const user = userEvent.setup();
    const writeText = rs.fn(async () => undefined);
    stubClipboard({ secure: true, writeText });
    const { connection } = openNetwork();
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('should keep the button as it was and say so when the browser refuses the clipboard', async () => {
    const user = userEvent.setup();
    const write = rs.fn(async () => {
      throw new Error('denied');
    });
    stubClipboard({ secure: true, writeText: write });
    const { connection } = openNetwork();
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(write).toHaveBeenCalledWith(LINK);
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not copy');
  });
});
