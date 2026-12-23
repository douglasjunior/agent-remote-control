import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ticketAnswer } from '../test/preview-ticket.js';
import { openConversation } from '../test/render-app.js';

import { PREVIEW_POLL_MS } from './preview/use-preview.js';


const defaultMatchMedia = globalThis.matchMedia;
const narrowWindow = () => rs.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: rs.fn(), removeEventListener: rs.fn() }));
const conversationNav = () => screen.getByRole('navigation', { name: 'Conversation' });
const failedState: ServerEvent = {
  type: 'preview.state',
  project: 'shop',
  mode: 'dev',
  configured: true,
  previews: [{ name: 'web', bundled: true }],
  state: { status: 'active', setup: [], services: [{ name: 'web', web: true, dependsOn: [], phases: ['start'], status: 'failed', phase: 'start', error: 'Port in use' }] },
};
const runningState: ServerEvent = {
  type: 'preview.state',
  project: 'shop',
  mode: 'dev',
  configured: true,
  previews: [{ name: 'web', bundled: true }],
  state: { status: 'active', setup: [], services: [{ name: 'web', web: true, dependsOn: [], phases: ['start'], status: 'running', proxyPort: 5201, revision: 0 }] },
};

function responsiveWindow(initialCompact: boolean) {
  let matches = initialCompact;
  const listeners = new Set<(event: { matches: boolean }) => void>();
  rs.stubGlobal('matchMedia', () => ({
    get matches() { return matches; },
    addEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => { listeners.add(listener); },
    removeEventListener: (_event: string, listener: (event: { matches: boolean }) => void) => { listeners.delete(listener); },
  }));
  return (nextCompact: boolean) => {
    matches = nextCompact;
    act(() => listeners.forEach(listener => listener({ matches })));
  };
}

describe('ConversationView preview', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    rs.useRealTimers();
    rs.stubGlobal('matchMedia', defaultMatchMedia);
    cleanup();
  });

  describe('narrow window', () => {
    it('should offer Preview in the navigation and show the panel in place of the chat when it is selected', async () => {
      narrowWindow();
      const user = userEvent.setup();
      const { router } = openConversation();
      expect(within(conversationNav()).getAllByRole('link').map(link => link.textContent)).toEqual(['Chat', 'Tasks', 'Preview', 'Squad']);
      expect(screen.queryByRole('complementary', { name: 'Preview' })).not.toBeInTheDocument();

      await user.click(within(conversationNav()).getByRole('link', { name: 'Preview' }));

      expect(router.state.location.pathname).toBe('/c/c1/preview');
      expect(within(conversationNav()).getByRole('link', { name: 'Preview' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('complementary', { name: 'Preview' })).toBeVisible();
      expect(screen.getByRole('textbox', { name: 'Message', hidden: true })).not.toBeVisible();
      expect(screen.queryByRole('button', { name: /preview$/i })).not.toBeInTheDocument();
    });

    it('should leave the conversation title out of the Preview section only', async () => {
      narrowWindow();
      const user = userEvent.setup();
      openConversation();
      expect(screen.getByRole('heading', { name: 'My task' })).toBeInTheDocument();

      await user.click(within(conversationNav()).getByRole('link', { name: 'Preview' }));
      expect(screen.queryByRole('heading', { name: 'My task' })).not.toBeInTheDocument();

      await user.click(within(conversationNav()).getByRole('link', { name: 'Chat' }));
      expect(screen.getByRole('heading', { name: 'My task' })).toBeInTheDocument();
    });

    it('should keep the preview mounted and hidden while stopping polling in Chat, then resume without remounting the iframe', async () => {
      rs.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      narrowWindow();
      const { connection, router } = openConversation();
      act(() => {
        connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
        connection.emitEvent({ type: 'preview.focus', conversationId: 'c1', target: { project: 'shop' } });
      });
      const panel = screen.getByRole('complementary', { name: 'Preview' });
      act(() => connection.emitEvent(runningState));
      await act(async () => connection.emitEvent(ticketAnswer(connection, 't1', 5201)));
      const frame = within(panel).getByTitle('Preview of shop · web');
      const opensBefore = connection.sent.filter(command => command.type === 'preview.open').length;

      fireEvent.click(screen.getByRole('link', { name: 'Chat' }));

      expect(router.state.location.pathname).toBe('/c/c1');
      const hiddenPanel = screen.getByRole('complementary', { name: 'Preview', hidden: true });
      expect(hiddenPanel).toBe(panel);
      expect(hiddenPanel).not.toBeVisible();
      expect(within(hiddenPanel).getByTitle('Preview of shop · web')).toBe(frame);

      act(() => rs.advanceTimersByTime(PREVIEW_POLL_MS * 2));
      expect(connection.sent.filter(command => command.type === 'preview.open')).toHaveLength(opensBefore);

      fireEvent.click(screen.getByRole('link', { name: 'Preview' }));

      expect(router.state.location.pathname).toBe('/c/c1/preview');
      expect(screen.getByRole('complementary', { name: 'Preview' })).toBe(panel);
      expect(panel).toBeVisible();
      expect(within(panel).getByTitle('Preview of shop · web')).toBe(frame);
      expect(connection.sent.filter(command => command.type === 'preview.open')).toHaveLength(opensBefore + 1);

      act(() => rs.advanceTimersByTime(PREVIEW_POLL_MS));
      expect(connection.sent.filter(command => command.type === 'preview.open')).toHaveLength(opensBefore + 2);
    });

    it('should navigate to the Preview section and select the target on preview.focus', () => {
      narrowWindow();
      const { connection, router } = openConversation();

      act(() => {
        connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
        connection.emitEvent({ type: 'preview.focus', conversationId: 'c1', target: { project: 'shop' } });
      });

      expect(router.state.location.pathname).toBe('/c/c1/preview');
      expect(screen.getByRole('complementary', { name: 'Preview' })).toBeVisible();
      expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop');
    });

    it('should switch to the chat with the draft in the composer when the panel drafts a message', async () => {
      narrowWindow();
      const user = userEvent.setup();
      const { connection, router } = openConversation();
      act(() => {
        connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
        connection.emitEvent({ type: 'preview.focus', conversationId: 'c1', target: { project: 'shop' } });
      });
      act(() => connection.emitEvent(failedState));

      await user.click(await screen.findByRole('button', { name: 'Request a fix' }));

      expect(router.state.location.pathname).toBe('/c/c1');
      expect(screen.getByRole('complementary', { name: 'Preview', hidden: true })).not.toBeVisible();
      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveDisplayValue(/Error: Port in use/);
    });
  });

  describe('wide window', () => {
    it('should keep the navigation to Chat and Tasks and the preview behind its toggle', () => {
      openConversation();

      expect(within(conversationNav()).getAllByRole('link').map(link => link.textContent)).toEqual(['Chat', 'Tasks']);
      expect(screen.queryByRole('complementary', { name: 'Preview' })).not.toBeInTheDocument();
    });

    it('should open the panel and land on the chat when the preview route is opened', async () => {
      const { router } = openConversation();

      await act(() => router.navigate('/c/c1/preview'));

      expect(router.state.location.pathname).toBe('/c/c1');
      expect(screen.getByRole('complementary', { name: 'Preview' })).toBeVisible();
      expect(localStorage.getItem('arc.previewPanelOpen')).toBe('true');
    });

    it('should hand a draft to the composer without leaving the route', async () => {
      const user = userEvent.setup();
      const { connection, router } = openConversation();
      act(() => {
        connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
        connection.emitEvent({ type: 'preview.focus', conversationId: 'c1', target: { project: 'shop' } });
      });
      act(() => connection.emitEvent(failedState));

      await user.click(await screen.findByRole('button', { name: 'Request a fix' }));

      expect(router.state.location.pathname).toBe('/c/c1');
      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveDisplayValue(/Error: Port in use/);
    });
  });

  describe('crossing the compact breakpoint', () => {
    it('should keep the same preview panel and iframe mounted without reloading across the 819px breakpoint', async () => {
      const setCompact = responsiveWindow(true);
      const user = userEvent.setup();
      const { connection, router } = openConversation();
      act(() => {
        connection.emitEvent({ type: 'projects.list', projects: ['shop'] });
        connection.emitEvent({ type: 'preview.focus', conversationId: 'c1', target: { project: 'shop' } });
      });
      const panel = screen.getByRole('complementary', { name: 'Preview' });
      act(() => connection.emitEvent(runningState));
      await act(async () => connection.emitEvent(ticketAnswer(connection, 't1', 5201)));
      const frame = within(panel).getByTitle('Preview of shop · web');

      setCompact(false);

      expect(router.state.location.pathname).toBe('/c/c1');
      expect(screen.getByRole('complementary', { name: 'Preview' })).toBe(panel);
      expect(within(panel).getByTitle('Preview of shop · web')).toBe(frame);

      await user.click(screen.getByRole('button', { name: 'Hide preview' }));
      expect(screen.getByRole('complementary', { name: 'Preview', hidden: true })).not.toBeVisible();

      setCompact(true);
      await user.click(screen.getByRole('link', { name: 'Preview' }));
      expect(screen.getByRole('complementary', { name: 'Preview' })).toBe(panel);
      expect(within(panel).getByTitle('Preview of shop · web')).toBe(frame);
    });
  });
});
