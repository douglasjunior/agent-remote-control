import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { stubClipboard } from '../../test/clipboard.js';
import { fakeDesktopApi } from '../../test/fake-desktop-api.js';
import { remoteSettingViews } from '../../test/remote-settings.js';
import { openConversation, renderApp } from '../../test/render-app.js';
import { desktopHost } from '../../test/test-host.js';
import { stubWideHub } from '../../test/wide-hub.js';


const LINK = 'https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret';
const QR = { name: 'QR code with the link to this server' };

stubWideHub();

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open on another device' }));
}

describe('ShareDialog', () => {
  it('should be open while the URL carries the share query, and close by removing only it', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/?share=1&keep=1');

    expect(screen.getByRole('dialog', { name: 'Open on another device' })).toBeInTheDocument();
    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Open on another device' })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?keep=1');
  });

  it('should open from the share query reaching a page that is already open', async () => {
    const { router } = renderApp('/');

    await act(() => router.navigate('/?share=1'));

    expect(screen.getByRole('dialog', { name: 'Open on another device' })).toBeInTheDocument();
  });

  it('should open over the conversation it shows when the desktop app asks, and share that conversation', async () => {
    const api = fakeDesktopApi();
    const { router, connection } = openConversation({ host: desktopHost(api) });
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    act(() => api.share());

    expect(router.state.location.pathname).toBe('/c/c1');
    expect(router.state.location.search).toBe('?share=1');
    expect(screen.getByRole('dialog', { name: 'Open on another device' })).toBeInTheDocument();
    expect(screen.getByText('https://arc.example.com/i/0123456789abcdef0123/c/c1#fp=AAAA&token=secret')).toBeInTheDocument();
  });

  it('should ask for the link once connected and show nothing until the host answers', async () => {
    const user = userEvent.setup();
    const { connection } = renderApp('/');

    expect(connection.sent.filter(command => command.type === 'remote.link.get')).toHaveLength(1);
    await openDialog(user);

    expect(connection.sent.filter(command => command.type === 'remote.link.get')).toHaveLength(1);
    expect(screen.getByRole('dialog', { name: 'Open on another device' })).toBeInTheDocument();
    expect(screen.getByText('Loading the link…')).toBeInTheDocument();
    expect(screen.queryByRole('img', QR)).not.toBeInTheDocument();
  });

  it('should show the QR code, the link, a warning and copy the link', async () => {
    const user = userEvent.setup();
    const writeText = rs.fn(async () => undefined);
    stubClipboard({ secure: true, writeText });
    const { connection } = renderApp('/');
    await openDialog(user);
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    expect(screen.getByRole('img', QR).querySelector('path')).not.toBeNull();
    expect(screen.getByText(LINK)).toBeInTheDocument();
    expect(screen.getByText(/Anyone who scans this code can control your agents/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(LINK);
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('should copy the link over plain HTTP from inside the dialog', async () => {
    const user = userEvent.setup();
    let parent: Element | null = null;
    stubClipboard({
      secure: false,
      execCommand: () => {
        parent = document.activeElement!.parentElement;
        return true;
      },
    });
    const { connection } = renderApp('/');
    await openDialog(user);
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(parent).toBe(screen.getByRole('dialog', { name: 'Open on another device' }));
    expect(screen.getByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('should say when the link could not be copied', async () => {
    const user = userEvent.setup();
    stubClipboard({ secure: false });
    const { connection } = renderApp('/');
    await openDialog(user);
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    await user.click(screen.getByRole('button', { name: 'Copy link' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Could not copy. Select the link');
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeInTheDocument();
  });

  it('should carry the open conversation in the link', async () => {
    const user = userEvent.setup();
    const { connection } = openConversation();
    await openDialog(user);
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));

    expect(screen.getByText('https://arc.example.com/i/0123456789abcdef0123/c/c1#fp=AAAA&token=secret')).toBeInTheDocument();
  });

  async function openRemoteOff() {
    const user = userEvent.setup();
    const { connection } = renderApp('/');
    await openDialog(user);
    act(() => connection.emitEvent({ type: 'remote.link', link: null }));
    act(() => connection.emitEvent({ type: 'settings', settings: remoteSettingViews(false, '') }));
    const requests = () => connection.sent.filter(command => command.type === 'settings.set') as unknown as { requestId: string; changes: unknown }[];
    return { user, connection, requests };
  }

  it('should explain how to turn remote access on instead of promising a code while it is off', async () => {
    await openRemoteOff();

    expect(screen.getByText('Turn on remote access to open ARC on your phone, from anywhere.')).toBeInTheDocument();
    expect(screen.queryByText(/Scan the code/)).not.toBeInTheDocument();
    expect(screen.queryByRole('img', QR)).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /ARC's public server/ })).toBeChecked();
    expect(screen.queryByLabelText('Server address')).not.toBeInTheDocument();
  });

  it('should turn remote access on with the public server and show the code', async () => {
    const { user, connection, requests } = await openRemoteOff();

    await user.click(screen.getByRole('switch', { name: 'Remote access' }));
    expect(requests()[0]!.changes).toEqual({ REMOTE_ENABLED: true, REMOTE_URL: 'https://arc-p2p-server.arc.douglasjunior.work' });

    act(() => connection.emitEvent({ type: 'settings.result', requestId: requests()[0]!.requestId, ok: true }));
    act(() => connection.emitEvent({ type: 'remote.link', link: LINK }));
    expect(await screen.findByRole('img', QR)).toBeInTheDocument();
    expect(screen.getByText('Scan the code with the camera of your phone to continue there.')).toBeInTheDocument();
  });

  it('should keep the address and show the refusal when the server does not save it', async () => {
    const { user, connection, requests } = await openRemoteOff();
    await user.click(screen.getByRole('radio', { name: 'My own server' }));
    await user.type(screen.getByLabelText('Server address'), 'https://arc.example.com');
    await user.click(screen.getByRole('switch', { name: 'Remote access' }));

    act(() => connection.emitEvent({ type: 'settings.result', requestId: requests()[0]!.requestId, ok: false, error: 'Could not save' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Could not save');
    expect(screen.getByLabelText('Server address')).toHaveValue('https://arc.example.com');
  });
});
