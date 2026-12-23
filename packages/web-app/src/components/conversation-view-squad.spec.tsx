import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AT, openConversation, userEntry } from '../test/render-app.js';


const delegation = (id: string, role: string, roleName: string, summary: string, phase: 'started' | 'finished' = 'started'): ConversationEntry => ({
  id, at: AT, type: 'delegation', delegationId: role, phase, round: 1, role, roleName, prompt: 'Do the work', summary, ...(phase === 'finished' ? { durationMs: 3000 } : {}),
});
const answer: ConversationEntry = { id: 'r1', at: AT, type: 'agent_response', status: 'completed', response: 'All finished' };
const interim: ConversationEntry = { id: 'i1', at: AT, type: 'interim', text: 'Briefing the team' };

const squad = () => screen.getByRole('region', { name: 'Your squad', hidden: true });
const setState = (connection: ReturnType<typeof openConversation>['connection'], state: 'running' | 'idle') => act(() => connection.emitEvent({ type: 'conversation.state', conversationId: 'c1', state }));
const defaultMatchMedia = globalThis.matchMedia;
const narrowWindow = () => rs.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: rs.fn(), removeEventListener: rs.fn() }));
const conversationNav = () => screen.getByRole('navigation', { name: 'Conversation' });
const question: ConversationEntry = {
  id: 'q1', at: AT, type: 'question', askerRole: 'DEVELOPER', askerRoleName: 'Developer', text: 'Which branch?', options: ['main'], number: 1, total: 1, closed: false,
};

describe('ConversationView squad', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    rs.stubGlobal('matchMedia', defaultMatchMedia);
    rs.restoreAllMocks();
  });

  it('should show the chat and the squad panel side by side on a wide window', () => {
    openConversation();

    expect(squad()).toBeInTheDocument();
    expect(within(squad()).getByRole('button', { name: 'Agent settings' })).toBeInTheDocument();
    expect(within(conversationNav()).getAllByRole('link').map(link => link.textContent)).toEqual(['Chat', 'Tasks']);
  });

  it('should place the preview and squad toggles at the end of the top bar, the squad one last, and keep them out of the conversation header', () => {
    openConversation();

    const topBar = document.querySelector('header')!;
    const toggles = within(topBar).getAllByRole('button', { name: /preview|squad panel/ });
    expect(toggles.map(toggle => toggle.getAttribute('aria-label'))).toEqual(['Show preview', 'Hide squad panel']);
    expect(toggles[0]).toHaveAttribute('aria-controls', 'preview-panel');
    expect(toggles[1]).toHaveAttribute('aria-controls', 'squad-panel');
    expect(topBar.firstElementChild?.lastElementChild?.lastElementChild?.lastElementChild).toBe(toggles[1]);
    expect(within(conversationNav().parentElement!).queryByRole('button', { name: /squad panel|preview/ })).not.toBeInTheDocument();
  });

  it('should open the panel and land on the chat when the squad route is opened on a wide window', async () => {
    const user = userEvent.setup();
    const { router } = openConversation();
    await user.click(screen.getByRole('button', { name: 'Hide squad panel' }));

    await act(() => router.navigate('/c/c1/squad'));

    expect(router.state.location.pathname).toBe('/c/c1');
    expect(document.getElementById('squad-panel')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
  });

  describe('narrow window', () => {
    it('should show chat, tasks and squad as one navigation, Squad carrying the tally', async () => {
      narrowWindow();
      const user = userEvent.setup();
      const { connection, router } = openConversation({ entries: [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it')] });
      setState(connection, 'running');

      expect(screen.queryByRole('tab')).not.toBeInTheDocument();
      expect(within(conversationNav()).getByRole('link', { name: 'Chat' })).toHaveAttribute('aria-current', 'page');
      expect(squad()).not.toBeVisible();

      await user.click(screen.getByRole('link', { name: 'Squad, 1 working' }));

      expect(router.state.location.pathname).toBe('/c/c1/squad');
      expect(screen.getByRole('link', { name: 'Squad, 1 working' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Chat' })).not.toHaveAttribute('aria-current');
      expect(squad()).toBeVisible();
      expect(screen.getByRole('textbox', { name: 'Message', hidden: true })).not.toBeVisible();
    });

    it('should name a squad that needs the user, and say nothing of an idle one', async () => {
      narrowWindow();
      const { connection } = openConversation({ entries: [userEntry('u1')] });
      expect(screen.getByRole('link', { name: 'Squad' })).toBeInTheDocument();

      act(() => connection.emitEvent({
        type: 'conversation.history',
        conversationId: 'c1',
        entries: [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it'), question, userEntry('u2')],
        start: 0,
        state: 'running',
      }));

      expect(screen.getByRole('link', { name: 'Squad, needs your answer' })).toBeInTheDocument();
    });

    it('should show the board under the navigation, keeping the squad and the chat mounted', async () => {
      narrowWindow();
      const user = userEvent.setup();
      const { router } = openConversation();

      await user.click(screen.getByRole('link', { name: 'Tasks' }));

      expect(router.state.location.pathname).toBe('/c/c1/tasks');
      expect(screen.getByRole('heading', { name: 'Mission board' })).toBeInTheDocument();
      expect(squad()).not.toBeVisible();
      expect(screen.getByRole('textbox', { name: 'Message', hidden: true })).not.toBeVisible();
    });
  });

  it('should continue an agent a restart stopped from its station', async () => {
    const user = userEvent.setup();
    const { connection } = openConversation({ entries: [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it')] });
    const send = rs.spyOn(connection, 'send');
    act(() => connection.emitEvent({
      type: 'conversation.interrupted',
      conversationId: 'c1',
      interrupted: [{ id: 'w', role: 'DEVELOPER', roleName: 'Developer', projectName: null, summary: 'Build it' }],
    }));

    await user.click(within(squad()).getByRole('button', { name: /^Continue/ }));

    expect(send).toHaveBeenCalledWith({ type: 'work.resume', conversationId: 'c1', workId: 'w' });
  });

  describe('waiting station', () => {
    const entries = [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it'), question, userEntry('u2')];

    it('should take the reader to the open question and focus its first control, besides selecting the station', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation({ entries });
      setState(connection, 'running');

      await user.click(within(squad()).getByRole('button', { name: /Developer/ }));

      // The feed moves to the question on the next frame, after the click settles.
      await waitFor(() => expect(screen.getByRole('button', { name: 'main' })).toHaveFocus());
      expect(screen.getByRole('button', { name: 'Developer only, show everyone' })).toBeInTheDocument();
    });

    it('should leave the focus alone when the clicked station is not waiting', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation({ entries });
      setState(connection, 'running');

      await user.click(within(squad()).getByRole('button', { name: /Git Ops/ }));

      expect(screen.getByRole('button', { name: 'main' })).not.toHaveFocus();
    });

    it('should switch from the squad of a narrow window to the chat first', async () => {
      narrowWindow();
      const user = userEvent.setup();
      const { connection, router } = openConversation({ entries });
      setState(connection, 'running');
      await user.click(screen.getByRole('link', { name: /^Squad/ }));

      await user.click(within(squad()).getByRole('button', { name: /Developer/ }));

      expect(router.state.location.pathname).toBe('/c/c1');
      await waitFor(() => expect(screen.getByRole('button', { name: 'main' })).toHaveFocus());
    });

    it('should leave the board of a wide window for the chat first', async () => {
      const user = userEvent.setup();
      const { connection, router } = openConversation({ entries });
      setState(connection, 'running');
      await act(() => router.navigate('/c/c1/tasks'));

      await user.click(within(squad()).getByRole('button', { name: /Developer/ }));

      expect(router.state.location.pathname).toBe('/c/c1');
      await waitFor(() => expect(screen.getByRole('button', { name: 'main' })).toHaveFocus());
    });
  });

  it('should focus an agent from its station, dim the others, and clear from the chip', async () => {
    const user = userEvent.setup();
    openConversation({ entries: [userEntry('u1'), interim, delegation('d1', 'DEVELOPER', 'Developer', 'Build it'), delegation('d2', 'GIT_OPS', 'Git Ops', 'Ship it')] });
    const feed = within(screen.getByTestId('message-viewport'));
    const dimmed = (text: string) => feed.getByText(text).closest('[data-dimmed]')!.getAttribute('data-dimmed');

    await user.click(within(squad()).getByRole('button', { name: /Developer/ }));

    expect(dimmed('Briefing the team')).toBe('true');
    expect(dimmed('Ship it')).toBe('true');
    expect(dimmed('Build it')).toBe('false');
    expect(dimmed('u1')).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Developer only, show everyone' }));

    expect(screen.queryByRole('button', { name: /only, show everyone/ })).not.toBeInTheDocument();
    expect(dimmed('Briefing the team')).toBe('false');
  });

  it('should focus the CEO by clicking its name in the feed, and toggle it off', async () => {
    const user = userEvent.setup();
    openConversation({ entries: [userEntry('u1'), interim] });

    await user.click(screen.getByRole('button', { name: 'Show only CEO' }));
    expect(screen.getByRole('button', { name: 'CEO only, show everyone' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show only CEO' }));
    expect(screen.queryByRole('button', { name: /only, show everyone/ })).not.toBeInTheDocument();
  });

  it('should forget the focus when another conversation opens', async () => {
    const user = userEvent.setup();
    const { router } = openConversation({ entries: [userEntry('u1'), interim] });
    await user.click(screen.getByRole('button', { name: 'Show only CEO' }));

    await act(() => router.navigate('/c/c2'));

    expect(screen.queryByRole('button', { name: /only, show everyone/ })).not.toBeInTheDocument();
  });

  it('should highlight the station of the feed item under the pointer', async () => {
    const user = userEvent.setup();
    openConversation({ entries: [userEntry('u1'), interim] });
    const ceo = within(squad()).getByRole('button', { name: /CEO/ });
    expect(ceo.className).not.toContain('_14%');

    await user.hover(screen.getByText('Briefing the team'));
    expect(ceo.className).toContain('_14%');

    await user.unhover(screen.getByText('Briefing the team'));
    expect(ceo.className).not.toContain('_14%');
  });

  it('should play the delivery moment when a running turn that delegated ends with its answer', () => {
    const { connection } = openConversation({ entries: [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it')] });
    setState(connection, 'running');
    expect(squad()).not.toHaveAttribute('data-delivered');
    act(() => connection.emitEvent({ type: 'conversation.entry', conversationId: 'c1', entry: answer, position: 2 }));
    expect(squad()).toHaveAttribute('data-delivered', 'true');

    setState(connection, 'idle');
    expect(squad()).toHaveAttribute('data-delivered', 'true');
  });

  it('should not play the delivery moment when an old conversation is opened', () => {
    openConversation({ entries: [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it', 'finished'), answer] });

    expect(squad()).not.toHaveAttribute('data-delivered');
  });

  describe('collapsible panel', () => {
    const panel = () => document.getElementById('squad-panel')!;

    it('should be open by default and collapse and restore with the toggle', async () => {
      const user = userEvent.setup();
      openConversation();
      const toggle = screen.getByRole('button', { name: 'Hide squad panel' });
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(toggle).toHaveAttribute('aria-controls', 'squad-panel');
      expect(panel()).toBeVisible();

      await user.click(toggle);
      expect(panel()).not.toBeVisible();
      expect(screen.getByRole('button', { name: 'Show squad panel' })).toHaveAttribute('aria-expanded', 'false');

      await user.click(screen.getByRole('button', { name: 'Show squad panel' }));
      expect(panel()).toBeVisible();
    });

    it('should keep the panel mounted while collapsed', async () => {
      const user = userEvent.setup();
      openConversation();
      await user.click(screen.getByRole('button', { name: 'Hide squad panel' }));

      expect(squad()).toBeInTheDocument();
    });

    it('should store the choice and start collapsed when a collapsed choice is stored', async () => {
      const user = userEvent.setup();
      openConversation();
      await user.click(screen.getByRole('button', { name: 'Hide squad panel' }));
      expect(localStorage.getItem('arc.squadPanelOpen')).toBe('false');
      cleanup();

      const read = Storage.prototype.getItem;
      rs.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
        return key === 'arc.squadPanelOpen' ? 'false' : read.call(this, key);
      });
      openConversation();

      expect(panel()).not.toBeVisible();
      expect(screen.getByRole('button', { name: 'Show squad panel' })).toBeInTheDocument();
    });

    it('should still toggles when storage throws', async () => {
      const read = Storage.prototype.getItem;
      const write = Storage.prototype.setItem;
      rs.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
        if (key === 'arc.squadPanelOpen') {
          throw new Error('blocked');
        }
        return read.call(this, key);
      });
      rs.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
        if (key === 'arc.squadPanelOpen') {
          throw new Error('blocked');
        }
        write.call(this, key, value);
      });
      const user = userEvent.setup();
      openConversation();
      expect(panel()).toBeVisible();

      await user.click(screen.getByRole('button', { name: 'Hide squad panel' }));
      expect(panel()).not.toBeVisible();
    });

    it('should flag a collapsed panel when an agent waits for the user', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation({ entries: [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it'), question, userEntry('u2')] });
      setState(connection, 'running');
      await user.click(screen.getByRole('button', { name: 'Hide squad panel' }));

      expect(screen.getByRole('button', { name: /^Show squad panel \(.*needs your answer/ })).toBeInTheDocument();
    });

    it('should flag a collapsed panel when work is stopped and show no flag when nothing needs attention', async () => {
      const user = userEvent.setup();
      const { connection } = openConversation({ entries: [userEntry('u1'), delegation('d1', 'DEVELOPER', 'Developer', 'Build it')] });
      await user.click(screen.getByRole('button', { name: 'Hide squad panel' }));
      expect(screen.getByRole('button', { name: 'Show squad panel' })).toBeInTheDocument();

      act(() => connection.emitEvent({
        type: 'conversation.interrupted',
        conversationId: 'c1',
        interrupted: [{ id: 'w', role: 'DEVELOPER', roleName: 'Developer', projectName: null, summary: 'Build it' }],
      }));
      expect(screen.getByRole('button', { name: 'Show squad panel (1 stopped)' })).toBeInTheDocument();
    });

    it('should offer no toggle on narrow windows, where the navigation reaches the squad', () => {
      narrowWindow();
      openConversation();

      expect(screen.queryByRole('button', { name: /squad panel/ })).not.toBeInTheDocument();
    });
  });
});
