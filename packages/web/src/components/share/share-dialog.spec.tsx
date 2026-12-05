import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { stubClipboard } from '../../test/clipboard.js';
import { openConversation, renderApp } from '../../test/render-app.js';
import { stubWideHub } from '../../test/wide-hub.js';


const LINK = 'https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret';
const QR = { name: 'QR code with the link to this server' };

stubWideHub();

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Open on another device' }));
}

describe('ShareDialog', () => {
  it('should open the dialog from the share query and remove the query', () => {
    const { router } = renderApp('/?share=1&keep=1');

    expect(screen.getByRole('dialog', { name: 'Open on another device' })).toBeInTheDocument();
    expect(router.state.location.search).toBe('?keep=1');
  });

  it('should ask for the link only once opened and show nothing until the host answers', async () => {
    const user = userEvent.setup();
    const { connection } = renderApp('/');

    expect(connection.sent.filter(command => command.type === 'remote.link.get')).toHaveLength(0);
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

  it('should explain how to turn remote access on and lead to the advanced settings', async () => {
    const user = userEvent.setup();
    const { connection, router } = renderApp('/');
    await openDialog(user);
    act(() => connection.emitEvent({ type: 'remote.link', link: null }));

    expect(screen.getByText(/Remote access is off/)).toBeInTheDocument();
    expect(screen.queryByRole('img', QR)).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Settings, Advanced' }));

    expect(router.state.location.pathname).toBe('/settings/advanced');
    expect(screen.queryByRole('dialog', { name: 'Open on another device' })).not.toBeInTheDocument();
  });
});
