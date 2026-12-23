import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AT, renderApp } from '../test/render-app.js';


describe('AppLayout', () => {
  it('should ask for the token once the server refused the stored one', async () => {
    const { connection } = renderApp();
    connection.accessToken = null;
    act(() => connection.emitStatus('unauthorized'));
    expect(screen.getByLabelText('Access token')).toBeInTheDocument();
  });

  it.each([
    ['connecting', 'Connecting'],
    ['open', 'Connected'],
    ['closed', 'Disconnected'],
  ] as const)('should show the %s status in the badge', (status, label) => {
    const { connection } = renderApp();
    act(() => connection.emitStatus(status));
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it('should request the conversation list when the connection opens', () => {
    const { connection } = renderApp();
    expect(connection.sent).toContainEqual({ type: 'conversation.list' });
  });

  it('should create a conversation from the header outside the home screen', async () => {
    const user = userEvent.setup();
    const { connection, router } = renderApp('/settings/general');

    await user.click(screen.getByRole('button', { name: 'New conversation' }));
    const create = connection.sent.find(command => command.type === 'conversation.create');
    expect(create).toBeDefined();

    act(() => connection.emitEvent({
      type: 'conversation.created',
      requestId: (create as { requestId: string }).requestId,
      conversation: { id: 'new', title: 'New', createdAt: AT, updatedAt: AT },
    }));
    expect(router.state.location.pathname).toBe('/c/new');
    expect(connection.sent).toContainEqual({ type: 'conversation.history', conversationId: 'new' });
    expect(connection.sent).toContainEqual({ type: 'profiles.get', conversationId: 'new' });
  });

  it('should focus the home composer from the header instead of creating a conversation at /', async () => {
    const user = userEvent.setup();
    const { connection, router } = renderApp();
    expect(screen.getByLabelText('Message')).not.toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'New conversation' }));

    expect(screen.getByLabelText('Message')).toHaveFocus();
    expect(connection.sent.some(command => command.type === 'conversation.create')).toBe(false);
    expect(router.state.location.pathname).toBe('/');
  });

  it('should not navigate for conversations created by another request', () => {
    const { connection, router } = renderApp();
    act(() => connection.emitEvent({
      type: 'conversation.created',
      requestId: 'someone-else',
      conversation: { id: 'x', title: 'X', createdAt: AT, updatedAt: AT },
    }));
    expect(router.state.location.pathname).toBe('/');
  });

  it('should list conversations with a spinner while running or queued', async () => {
    const user = userEvent.setup();
    const { connection } = renderApp();
    act(() => {
      connection.emitEvent({
        type: 'conversation.list',
        conversations: [
          { id: 'a', title: 'Alpha', createdAt: AT, updatedAt: AT },
          { id: 'b', title: 'Beta', createdAt: AT, updatedAt: AT },
        ],
      });
      connection.emitEvent({ type: 'conversation.state', conversationId: 'a', state: 'running' });
    });

    await user.click(screen.getByRole('button', { name: 'Show conversations' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Alpha')).toBeInTheDocument();
    expect(within(dialog).getAllByLabelText('Running')).toHaveLength(1);
  });

  it('should show when each conversation last changed and keep the label current', async () => {
    // Only the clock of the label: the dialog and user-event keep their real timers.
    rs.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    try {
      const user = userEvent.setup();
      rs.setSystemTime(new Date(AT));
      const { connection } = renderApp();
      act(() => connection.emitEvent({
        type: 'conversation.list',
        conversations: [{ id: 'a', title: 'Alpha', createdAt: AT, updatedAt: AT }],
      }));
      await user.click(screen.getByRole('button', { name: 'Show conversations' }));
      const dialog = within(screen.getByRole('dialog'));
      expect(dialog.getByText('just now')).toBeInTheDocument();

      act(() => rs.advanceTimersByTime(5 * 60_000));

      expect(dialog.getByText('5 minutes ago')).toBeInTheDocument();
    } finally {
      rs.useRealTimers();
    }
  });

  it('should keep the drawer closed on narrow screens until the toggle opens it', async () => {
    const user = userEvent.setup();
    renderApp();
    const toggle = screen.getByRole('button', { name: 'Show conversations' });

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('navigation', { name: 'Conversations' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(toggle);
    expect(within(screen.getByRole('dialog')).getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument();
  });

  it('should close the drawer after picking a conversation', async () => {
    const user = userEvent.setup();
    const { connection, router } = renderApp();
    act(() => connection.emitEvent({
      type: 'conversation.list',
      conversations: [{ id: 'a', title: 'Alpha', createdAt: AT, updatedAt: AT }],
    }));

    await user.click(screen.getByRole('button', { name: 'Show conversations' }));
    await user.click(within(screen.getByRole('dialog')).getByText('Alpha'));

    expect(router.state.location.pathname).toBe('/c/a');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  describe('on wide screens', () => {
    const wide = (query: string) => ({ matches: query === '(min-width: 768px)', addEventListener: rs.fn(), removeEventListener: rs.fn() });
    const defaultMatchMedia = globalThis.matchMedia;
    const dock = () => document.getElementById('conversation-list')!;

    beforeEach(() => {
      rs.stubGlobal('matchMedia', wide);
    });
    afterEach(() => {
      rs.stubGlobal('matchMedia', defaultMatchMedia);
      rs.restoreAllMocks();
    });

    it('should dock the list beside the page, closed by default, and toggle it with no drawer', async () => {
      const user = userEvent.setup();
      renderApp();
      const toggle = screen.getByRole('button', { name: 'Show conversations' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveAttribute('aria-controls', 'conversation-list');
      expect(dock()).not.toBeVisible();

      await user.click(toggle);
      expect(screen.getByRole('button', { name: 'Hide conversations' })).toHaveAttribute('aria-expanded', 'true');
      expect(dock()).toBeVisible();
      expect(within(dock()).getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Hide conversations' }));
      expect(dock()).not.toBeVisible();
    });

    it('should resize the docked list from its divider and keep the width', async () => {
      const user = userEvent.setup();
      renderApp();
      await user.click(screen.getByRole('button', { name: 'Show conversations' }));
      const divider = screen.getByRole('separator', { name: 'Resize the conversation list' });
      expect(divider).toHaveAttribute('aria-controls', 'conversation-list');
      expect(dock()).toHaveStyle({ width: '288px' });

      divider.focus();
      await user.keyboard('{ArrowRight}');

      expect(dock()).toHaveStyle({ width: '304px' });
      expect(localStorage.getItem('arc.conversationListWidth')).toBe('304');

      await user.dblClick(divider);

      expect(dock()).toHaveStyle({ width: '288px' });
      expect(localStorage.getItem('arc.conversationListWidth')).toBeNull();
    });

    it('should open the docked list from See all', async () => {
      const user = userEvent.setup();
      const { connection } = renderApp();
      act(() => connection.emitEvent({
        type: 'conversation.list',
        conversations: [{ id: 'a', title: 'Alpha', createdAt: AT, updatedAt: AT }],
      }));
      expect(dock()).not.toBeVisible();

      await user.click(screen.getByRole('button', { name: 'See all' }));

      expect(dock()).toBeVisible();
    });

    it('should not offer See all while the docked list is open', async () => {
      const user = userEvent.setup();
      const { connection } = renderApp();
      act(() => connection.emitEvent({
        type: 'conversation.list',
        conversations: [{ id: 'a', title: 'Alpha', createdAt: AT, updatedAt: AT }],
      }));
      expect(screen.getByRole('button', { name: 'See all' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Show conversations' }));
      expect(screen.queryByRole('button', { name: 'See all' })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Hide conversations' }));
      expect(screen.getByRole('button', { name: 'See all' })).toBeInTheDocument();
    });

    it('should stay open after picking a conversation', async () => {
      const user = userEvent.setup();
      const { connection, router } = renderApp();
      act(() => connection.emitEvent({
        type: 'conversation.list',
        conversations: [{ id: 'a', title: 'Alpha', createdAt: AT, updatedAt: AT }],
      }));
      await user.click(screen.getByRole('button', { name: 'Show conversations' }));
      await user.click(within(dock()).getByText('Alpha'));

      expect(router.state.location.pathname).toBe('/c/a');
      expect(dock()).toBeVisible();
    });

    it('should remember the choice and render when storage throws', async () => {
      const user = userEvent.setup();
      renderApp();
      await user.click(screen.getByRole('button', { name: 'Show conversations' }));
      expect(localStorage.getItem('arc.conversationListOpen')).toBe('true');
      cleanup();

      const read = Storage.prototype.getItem;
      rs.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
        if (key === 'arc.conversationListOpen') {
          return 'true';
        }
        return read.call(this, key);
      });
      renderApp();
      expect(dock()).toBeVisible();
      cleanup();

      rs.restoreAllMocks();
      rs.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
        if (key === 'arc.conversationListOpen') {
          throw new Error('blocked');
        }
        return read.call(this, key);
      });
      renderApp();
      expect(dock()).not.toBeVisible();
    });
  });

  it('should open the drawer from See all on the home screen', async () => {
    const user = userEvent.setup();
    const { connection } = renderApp();
    act(() => connection.emitEvent({
      type: 'conversation.list',
      conversations: [{ id: 'a', title: 'Alpha', createdAt: AT, updatedAt: AT }],
    }));

    await user.click(screen.getByRole('button', { name: 'See all' }));

    expect(within(screen.getByRole('dialog')).getByRole('navigation', { name: 'Conversations' })).toBeInTheDocument();
  });

  it('should put New conversation in the header, before the title, and not in the drawer', async () => {
    const user = userEvent.setup();
    const { connection } = renderApp('/c/c1');
    const header = screen.getAllByRole('banner')[0]!;
    const create = within(header).getByRole('button', { name: 'New conversation' });
    const title = within(header).getByRole('heading', { name: 'Agent Remote Control' });

    expect(within(header).getByRole('button', { name: 'Show conversations' }).compareDocumentPosition(create) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(create.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title).toHaveClass('min-w-0', 'truncate');

    await user.click(create);
    expect(connection.sent.some(command => command.type === 'conversation.create')).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Show conversations' }));
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /New conversation/ })).not.toBeInTheDocument();
  });
  it('should offer the page a place at the end of the top bar, and render nothing there for a page that uses none', () => {
    renderApp('/settings/general');

    const topBar = document.querySelector('header')!;
    const slot = topBar.firstElementChild!.lastElementChild!.lastElementChild!;
    expect(slot).toBeEmptyDOMElement();
    expect(within(topBar).getAllByRole('button').at(-1)).toHaveAccessibleName('Open on another device');
  });

  describe('below sm', () => {
    it('should keep the settings gear and the indicators in the header, with no Skills link, logins button or More menu', () => {
      renderApp();
      const header = screen.getByRole('banner');

      expect(within(header).getByRole('link', { name: 'Settings' })).not.toHaveClass('hidden');
      expect(within(header).getByRole('button', { name: /usage/i })).not.toHaveClass('hidden');
      expect(within(header).getByRole('button', { name: /over/ })).not.toHaveClass('hidden');
      expect(within(header).queryByRole('link', { name: 'Skills' })).not.toBeInTheDocument();
      expect(within(header).queryByRole('button', { name: /Agent logins/ })).not.toBeInTheDocument();
      expect(within(header).queryByRole('button', { name: 'More' })).not.toBeInTheDocument();
    });

    it('should open the settings hub from the gear, remembering the page it left', async () => {
      const user = userEvent.setup();
      const { router } = renderApp('/c/c1');

      await user.click(screen.getByRole('link', { name: 'Settings' }));

      expect(router.state.location.pathname).toBe('/settings');
      expect(router.state.location.state).toEqual({ returnTo: '/c/c1' });
    });

    it('should mark the gear while an agent needs a login, and not otherwise', () => {
      const { connection } = renderApp();
      const status = (state: 'authenticated' | 'unauthenticated') => act(() => connection.emitEvent({
        type: 'auth.status',
        fetchedAt: AT,
        agents: [{ agentId: 'claude', displayName: 'Claude Code', status: state }],
      }));

      status('authenticated');
      expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument();

      status('unauthenticated');
      expect(screen.getByRole('link', { name: 'Settings, agent login needed' })).toBeInTheDocument();
    });
  });
});
