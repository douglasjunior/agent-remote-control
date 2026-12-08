import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AppHost } from '../../host/app-host.js';
import { summary } from '../../test/artifact-fixtures.js';
import { stubClipboard } from '../../test/clipboard.js';
import { fakeDesktopApi } from '../../test/fake-desktop-api.js';
import { ticketAnswer } from '../../test/preview-ticket.js';
import { openConversation, type AppHarness } from '../../test/render-app.js';
import { desktopHost } from '../../test/test-host.js';

import { PREVIEW_POLL_MS } from './use-preview.js';


const DIRECT_NOTICE = 'Preview needs a direct connection. This one goes through a relay, which would slow the conversation down.';
const MIXED_CONTENT_NOTICE = 'Preview over this connection needs the page to be opened over http, or a direct remote connection.';
const PROXY_PORT = 5201;

/** A `preview.state` with the fields a test changes; the status decides which others it needs. */
function state(change: Record<string, unknown> = {}): ServerEvent {
  return {
    type: 'preview.state',
    project: 'shop',
    mode: 'dev',
    status: 'stopped',
    reason: 'not-started',
    revision: 0,
    configured: true,
    ...change,
  } as ServerEvent;
}

async function openPanel(projects: string[] = ['shop', 'blog'], withBoard = projects.length > 0, host?: AppHost) {
  const user = userEvent.setup();
  const app = openConversation({ host });
  act(() => {
    app.connection.emitEvent({ type: 'projects.list', projects });
    if (withBoard) {
      app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-1', title: 'Setup', projectName: projects[0] ?? 'shop' })] });
    }
  });
  await user.click(await screen.findByRole('button', { name: 'Show preview' }));
  return { user, app, panel: await screen.findByRole('complementary', { name: 'Preview' }) };
}

function sentOf(app: AppHarness, type: ClientCommand['type']) {
  return app.connection.sent.filter(command => command.type === type);
}

describe('PreviewPanel', () => {
  afterEach(() => {
    rs.useRealTimers();
  });

  it('should open from the conversation header, remember it and hide it without unmounting', async () => {
    const { user, panel } = await openPanel();
    expect(panel).toBeVisible();
    expect(localStorage.getItem('arc.previewPanelOpen')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Hide preview' }));

    const hiddenPanel = screen.getByRole('complementary', { name: 'Preview', hidden: true });
    expect(hiddenPanel).toBe(panel);
    expect(hiddenPanel).not.toBeVisible();
  });

  it('should open the first project and show its preview without any start or stop button', async () => {
    const { app, panel } = await openPanel();
    expect(sentOf(app, 'preview.open')).toEqual([{ type: 'preview.open', project: 'shop', mode: 'dev' }]);

    act(() => app.connection.emitEvent(state({ status: 'starting', phase: 'start' })));

    expect(within(panel).getByRole('status')).toHaveTextContent('Starting the dev server…');
    expect(within(panel).queryByRole('button', { name: /Start preview|Stop preview/ })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('should ask the CEO to set up a project that has no dev command, through the composer', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ configured: false })));

    expect(within(panel).getByText(/This app isn't ready to preview yet/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Ask to set up the preview' }));

    const composer = screen.getByRole('textbox', { name: 'Message' });
    expect(composer).toHaveValue('Set up the preview of the project "shop": find its setup, dev, build and output commands and record them.');
    expect(composer).toHaveFocus();
    expect(sentOf(app, 'message.send')).toHaveLength(0);
  });

  it('should say it is checking the preview until the server answers, and explain a refusal with a way to try again', async () => {
    const { user, app, panel } = await openPanel();
    expect(within(panel).getByRole('status')).toHaveTextContent('Checking the preview…');

    act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', reason: 'Unknown project "shop"' }));

    expect(within(panel).queryByText('Checking the preview…')).not.toBeInTheDocument();
    expect(within(panel).getByRole('alert')).toHaveTextContent('The preview can\'t be shown right now.');
    expect(within(panel).getByRole('alert')).toHaveTextContent('Unknown project "shop"');
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(sentOf(app, 'preview.retry')).toEqual([{ type: 'preview.retry', project: 'shop', mode: 'dev' }]);
  });

  it('should open the preview as soon as the server says the commands of its project changed', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ configured: false })));
    expect(within(panel).getByRole('button', { name: 'Ask to set up the preview' })).toBeInTheDocument();
    const opens = sentOf(app, 'preview.open').length;

    act(() => app.connection.emitEvent({ type: 'preview.commands', project: 'blog' }));
    expect(sentOf(app, 'preview.open')).toHaveLength(opens);

    act(() => app.connection.emitEvent({ type: 'preview.commands', project: 'shop' }));
    expect(sentOf(app, 'preview.open')).toHaveLength(opens + 1);
  });

  it('should open the preview again on a reconnection and when the server reports it stopped', async () => {
    const { app } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));
    expect(sentOf(app, 'preview.open')).toHaveLength(1);

    act(() => app.connection.emitStatus('connecting'));
    act(() => app.connection.emitStatus('open'));
    expect(sentOf(app, 'preview.open')).toHaveLength(2);

    act(() => app.connection.emitEvent(state({ status: 'stopped', reason: 'idle' })));
    expect(sentOf(app, 'preview.open')).toHaveLength(3);

    act(() => app.connection.emitEvent(state({ status: 'stopped', reason: 'idle', configured: false })));
    act(() => app.connection.emitEvent(state({ status: 'stopped', reason: 'shutdown' })));
    expect(sentOf(app, 'preview.open')).toHaveLength(3);
  });

  it('should show the dev server starting, or installing dependencies during setup', async () => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ status: 'starting', phase: 'setup' })));
    expect(within(panel).getByRole('status')).toHaveTextContent('Installing dependencies…');

    act(() => app.connection.emitEvent(state({ status: 'stopped', reason: 'idle' })));
    expect(within(panel).getByRole('status')).toHaveTextContent('Starting the preview…');
  });

  it('should reach the proxy on the host of the server address in the desktop app, and open it in the browser', async () => {
    const { app, panel } = await openPanel(['shop'], true, desktopHost(fakeDesktopApi({ address: { url: 'ws://127.0.0.1:4317', token: 't' } })));
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));

    expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', requestId: expect.any(String), project: 'shop', host: '127.0.0.1' }]);
    expect(within(panel).getByRole('button', { name: 'Open preview in your browser' })).toBeInTheDocument();
  });

  it('should show the running dev server in a sandboxed frame via a proxy ticket and reload it', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));

    expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', requestId: expect.any(String), project: 'shop', host: location.hostname }]);
    expect(within(panel).getByRole('status')).toHaveTextContent('Loading preview…');

    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't1', PROXY_PORT)));

    const frame = within(panel).getByTitle('Preview of shop');
    expect(frame).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t1`);
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    await user.click(within(panel).getByRole('button', { name: 'Reload preview' }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(2);
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't2', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t2`);
  });

  describe('open in a new tab', () => {
    const NEW_TAB = 'Open preview in a new tab';

    async function openRunning() {
      const opened = await openPanel();
      act(() => opened.app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));
      return opened;
    }
    const requests = (app: AppHarness) => sentOf(app, 'preview.ticket') as Extract<ClientCommand, { type: 'preview.ticket' }>[];
    const answer = (app: AppHarness, ticket: string, request = requests(app).at(-1)!) =>
      act(async () => app.connection.emitEvent(ticketAnswer(app.connection, ticket, PROXY_PORT, request)));
    const ticketedUrl = (ticket: string) => `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=${ticket}`;
    const fakePopup = () => ({ opener: {} as unknown, location: { href: '' }, close: rs.fn() });

    it('should open a blank window in the click and send it to the ticket answered to its own request, even while the frame still waits for its ticket', async () => {
      const popup = fakePopup();
      const open = rs.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const { user, app, panel } = await openRunning();
      const [frameRequest] = requests(app);

      await user.click(within(panel).getByRole('button', { name: NEW_TAB }));
      expect(open).toHaveBeenCalledWith('', '_blank');
      expect(popup.opener).toBeNull();
      const [, newTabRequest] = requests(app);
      expect(newTabRequest!.requestId).not.toBe(frameRequest!.requestId);
      expect(within(panel).getByRole('button', { name: NEW_TAB })).toBeDisabled();

      await answer(app, 'fresh', newTabRequest);
      await waitFor(() => expect(popup.location.href).toBe(ticketedUrl('fresh')));
      expect(within(panel).queryByTitle('Preview of shop')).not.toBeInTheDocument();
      await answer(app, 't1', frameRequest);

      expect(within(panel).getByTitle('Preview of shop')).toHaveAttribute('src', ticketedUrl('t1'));
      expect(within(panel).getByRole('button', { name: NEW_TAB })).toBeEnabled();
      expect(popup.close).not.toHaveBeenCalled();
    });

    it('should open the ticket address on its own when no blank window is given, as in the desktop app', async () => {
      const open = rs.spyOn(window, 'open').mockReturnValue(null);
      const { user, app, panel } = await openRunning();
      await answer(app, 't1');

      await user.click(within(panel).getByRole('button', { name: NEW_TAB }));
      await answer(app, 'fresh');

      await waitFor(() => expect(open).toHaveBeenCalledWith(ticketedUrl('fresh'), '_blank', 'noopener'));
    });

    it('should close the blank window at once and tell the person when the server refuses the ticket', async () => {
      const popup = fakePopup();
      rs.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const { user, app, panel } = await openRunning();

      await user.click(within(panel).getByRole('button', { name: NEW_TAB }));
      const request = requests(app).at(-1)!;
      await act(async () => app.connection.emitEvent({ type: 'preview.refused', requestId: request.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' }));

      expect(popup.close).toHaveBeenCalled();
      expect(popup.location.href).toBe('');
      expect(await screen.findByText('This preview is not running', { selector: '[data-sonner-toast] *' })).toBeInTheDocument();
      expect(within(panel).getByRole('button', { name: NEW_TAB })).toBeEnabled();
    });

    it('should close the blank window when no ticket arrives', async () => {
      const popup = fakePopup();
      rs.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const { app, panel } = await openRunning();
      await answer(app, 't1');
      rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        act(() => within(panel).getByRole('button', { name: NEW_TAB }).click());

        await act(() => rs.advanceTimersByTimeAsync(10_000));
      } finally {
        rs.useRealTimers();
      }

      expect(popup.close).toHaveBeenCalled();
      expect(popup.location.href).toBe('');
      expect(within(panel).getByRole('button', { name: NEW_TAB })).toBeEnabled();
    });
  });

  it('should request a fresh proxy ticket when the preview leaves running and starts again on the same port', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't1', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t1`);

    act(() => app.connection.emitEvent(state({ status: 'stopped', reason: 'idle' })));
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));

    expect(sentOf(app, 'preview.ticket')).toHaveLength(2);
    expect(within(panel).queryByTitle('Preview of shop')).not.toBeInTheDocument();
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't2', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t2`);
  });

  it('should show why the ticket was refused and ask for another when the person tries again', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));
    const [request] = sentOf(app, 'preview.ticket') as Extract<ClientCommand, { type: 'preview.ticket' }>[];

    await act(async () => app.connection.emitEvent({ type: 'preview.refused', requestId: request!.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' }));

    expect(within(panel).getByRole('alert')).toHaveTextContent('This preview is not running');
    expect(within(panel).queryByRole('status')).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(2);
    expect(within(panel).getByRole('status')).toHaveTextContent('Loading preview…');
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't2', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t2`);
  });

  it('should say when no ticket arrives', async () => {
    const { app, panel } = await openPanel();
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));

      await act(() => rs.advanceTimersByTimeAsync(10_000));
    } finally {
      rs.useRealTimers();
    }

    expect(within(panel).getByRole('alert')).toHaveTextContent('The preview did not answer. Try again.');
  });

  it('should explain a failure in plain words, keep the whole log to read and copy, and let the user try again', async () => {
    const { user, app, panel } = await openPanel();
    const writeText = rs.fn(async () => undefined);
    stubClipboard({ secure: true, writeText });

    act(() => app.connection.emitEvent(state({
      status: 'failed',
      phase: 'start',
      error: 'The dev server stopped with exit code 1',
      logs: ['first line', 'error: port in use'],
      logsCut: true,
    })));

    const alert = within(panel).getByRole('alert');
    expect(alert).toHaveTextContent('The app couldn\'t start.');
    expect(alert).toHaveTextContent('Starting the app failed.');
    expect(alert).toHaveTextContent('The dev server stopped with exit code 1');
    expect(alert).toHaveTextContent('The beginning of the log was cut.');
    expect(within(panel).getByLabelText('Start log')).toHaveTextContent('first line error: port in use');
    await user.click(within(panel).getByRole('button', { name: 'Copy the log' }));
    expect(writeText).toHaveBeenCalledWith('first line\nerror: port in use');
    expect(within(panel).getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(sentOf(app, 'preview.retry')).toEqual([{ type: 'preview.retry', project: 'shop', mode: 'dev' }]);
  });

  it('should say when the log could not be copied', async () => {
    const { user, app, panel } = await openPanel();
    stubClipboard({ secure: false });
    act(() => app.connection.emitEvent(state({ status: 'failed', phase: 'start', error: 'It stopped', logs: ['boom'], logsCut: false })));

    await user.click(within(panel).getByRole('button', { name: 'Copy the log' }));

    expect(within(panel).getByText(/Could not copy\. Select the log/)).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Copy the log' })).toBeInTheDocument();
  });

  it.each([
    ['setup', 'Installing what the app needs failed.', 'Installation log'],
    ['build', 'Building the app failed.', 'Build log'],
  ] as const)('should name the %s step that failed', async (phase, text, log) => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ status: 'failed', phase, error: 'It stopped', logs: ['boom'], logsCut: false })));

    expect(within(panel).getByRole('alert')).toHaveTextContent(text);
    expect(within(panel).getByLabelText(log)).toHaveTextContent('boom');
  });

  it('should ask the CEO to fix a failure through the composer, with the log in the message', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'failed', phase: 'setup', error: 'The setup command stopped with exit code 1', logs: ['ERR_PNPM_NO_LOCKFILE'], logsCut: false })));

    await user.click(within(panel).getByRole('button', { name: 'Request a fix' }));

    const composer = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    expect(composer.value).toContain('The preview of the project "shop" failed while installing its dependencies.');
    expect(composer.value).toContain('ERR_PNPM_NO_LOCKFILE');
    expect(composer.value).toContain('Find the cause, fix it and show the preview again.');
    expect(composer).toHaveFocus();
  });

  it('should show a failure that left no output', async () => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ status: 'failed', phase: 'start', error: 'The preview could not start: no port', logs: [], logsCut: false })));

    expect(within(panel).getByRole('alert')).toHaveTextContent('could not start');
    expect(within(panel).queryByLabelText('Start log')).not.toBeInTheDocument();
  });

  it('should show why the server refused a start, until a new state arrives', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ configured: false })));

    act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', reason: 'This project has no dev command yet.' }));
    expect(within(panel).getByRole('alert')).toHaveTextContent('This project has no dev command yet.');

    act(() => app.connection.emitEvent(state({ configured: false })));
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should ignore the refusal and the state of another project', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state()));

    act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'blog', reason: 'nope' }));
    act(() => app.connection.emitEvent(state({ project: 'blog', status: 'running', proxyPort: 5301 })));

    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(panel).queryByTitle('Preview of shop')).not.toBeInTheDocument();
  });

  it('should switch project, remember the choice per conversation and ask about the new one', async () => {
    const { user, app, panel } = await openPanel();

    await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
    await user.click(await screen.findByRole('option', { name: 'blog' }));

    expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'blog', mode: 'dev' });
    expect(localStorage.getItem('arc.previewTarget.c1')).toBe('blog');
    expect(localStorage.getItem('arc.previewTarget')).toBeNull();
  });

  it('should start on the project remembered for this conversation', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    localStorage.setItem('arc.previewTarget.c1', 'blog');
    act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] }));
    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'blog', mode: 'dev' });
  });

  it('should default to the single project of a feature when the board has no tasks yet', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => {
      app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
      app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'F-1', type: 'feature', projectName: null, projectNames: ['blog'] })] });
    });
    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'blog', mode: 'dev' });
  });

  it('should show No app yet instead of picking the first workspace project when the conversation has no project', async () => {
    const { app, panel } = await openPanel(['shop', 'blog'], false);

    expect(within(panel).getByText('No app yet')).toBeInTheDocument();
    expect(sentOf(app, 'preview.open')).toHaveLength(0);
    expect(within(panel).getByRole('combobox', { name: 'Preview project' })).toBeInTheDocument();
  });

  it('should open the preview panel and select the target on preview.focus', async () => {
    const app = openConversation();
    act(() => {
      app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
      app.connection.emitEvent({
        type: 'artifacts.list',
        conversationId: 'c1',
        artifacts: [summary({ id: 'T-3', title: 'Cart', projectName: 'shop' })],
      });
    });

    act(() => app.connection.emitEvent({
      type: 'preview.focus',
      conversationId: 'c1',
      target: { project: 'shop', task: { conversationId: 'c1', taskId: 'T-3' } },
    }));

    const panel = await screen.findByRole('complementary', { name: 'Preview' });
    expect(panel).toBeInTheDocument();
    expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop#T-3');
    act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
    expect(sentOf(app, 'preview.open')).toContainEqual({
      type: 'preview.open',
      project: 'shop',
      task: { conversationId: 'c1', taskId: 'T-3' },
      mode: 'dev',
    });
  });

  it('should switch to a focused task target immediately when the panel is already open', async () => {
    const { app } = await openPanel();
    act(() => {
      app.connection.emitEvent({
        type: 'artifacts.list',
        conversationId: 'c1',
        artifacts: [summary({ id: 'T-3', title: 'Cart', projectName: 'shop' })],
      });
      app.connection.emitEvent({
        type: 'preview.focus',
        conversationId: 'c1',
        target: { project: 'shop', task: { conversationId: 'c1', taskId: 'T-3' } },
      });
    });

    expect(sentOf(app, 'preview.open')).toContainEqual({
      type: 'preview.open',
      project: 'shop',
      task: { conversationId: 'c1', taskId: 'T-3' },
      mode: 'dev',
    });
  });

  it('should work when the browser blocks storage', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => {
      app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
      app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-1', title: 'Setup', projectName: 'shop' })] });
    });
    const blocked = () => {
      throw new Error('blocked');
    };
    rs.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    rs.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);

    await user.click(await screen.findByRole('button', { name: 'Show preview' }));
    const panel = await screen.findByRole('complementary', { name: 'Preview' });
    await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
    await user.click(await screen.findByRole('option', { name: 'blog' }));

    expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'blog', mode: 'dev' });
    rs.restoreAllMocks();
  });

  it('should ask again every minute while the panel is open, and stop asking once it is closed', async () => {
    rs.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { user, app } = await openPanel();
    const before = sentOf(app, 'preview.open').length;

    act(() => rs.advanceTimersByTime(PREVIEW_POLL_MS));
    expect(sentOf(app, 'preview.open')).toHaveLength(before + 1);

    await user.click(screen.getByRole('button', { name: 'Hide preview' }));
    act(() => rs.advanceTimersByTime(PREVIEW_POLL_MS * 3));
    expect(sentOf(app, 'preview.open')).toHaveLength(before + 1);
  });

  it('should say there is no project to preview yet', async () => {
    const { app, panel } = await openPanel([]);

    expect(within(panel).getByText('No app yet')).toBeInTheDocument();
    expect(sentOf(app, 'preview.open')).toHaveLength(0);
  });

  it('should say no preview needs a direct connection when a relay carries the connection, and ask nothing', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop'] }));
    act(() => app.connection.emitTransport('turn'));

    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(await screen.findByText(DIRECT_NOTICE)).toBeInTheDocument();
    expect(app.connection.previewChannels).toHaveLength(0);
    expect(sentOf(app, 'preview.open')).toHaveLength(0);
    expect(screen.queryByTitle('Preview of shop')).not.toBeInTheDocument();
  });

  it('should open the proxy preview over WebSocket regardless of the page hostname, including IPv6', async () => {
    const original = window.location;
    rs.stubGlobal('location', {
      protocol: original.protocol,
      host: original.host,
      pathname: original.pathname,
      search: original.search,
      hash: original.hash,
      hostname: '[::1]',
    });
    try {
      const { app, panel } = await openPanel();
      act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));
      await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'v6', PROXY_PORT)));

      expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', requestId: expect.any(String), project: 'shop', host: '[::1]' }]);
      expect(within(panel).getByTitle('Preview of shop')).toHaveAttribute('src', `http://[::1]:${PROXY_PORT}/?__arc_ticket=v6`);
    } finally {
      rs.stubGlobal('location', original);
    }
  });

  it('should say a page served over https cannot show the proxy preview, and ask nothing', async () => {
    const original = window.location;
    rs.stubGlobal('location', { protocol: 'https:', host: original.host, hostname: original.hostname, pathname: original.pathname, search: original.search, hash: original.hash });
    try {
      const user = userEvent.setup();
      const app = openConversation();
      act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop'] }));

      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(await screen.findByText(MIXED_CONTENT_NOTICE)).toBeInTheDocument();
      expect(sentOf(app, 'preview.open')).toHaveLength(0);
      expect(sentOf(app, 'preview.ticket')).toHaveLength(0);
    } finally {
      rs.stubGlobal('location', original);
    }
  });

  describe('task folders', () => {
    const TASK = { conversationId: 'c1', taskId: 'T-3' };

    async function openWithTasks() {
      const user = userEvent.setup();
      const app = openConversation();
      act(() => {
        app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
        app.connection.emitEvent({
          type: 'artifacts.list',
          conversationId: 'c1',
          artifacts: [summary({ id: 'T-3', title: 'Cart', projectName: 'shop' }), summary({ id: 'T-4', title: 'No folder', projectName: 'shop' })],
        });
      });
      await user.click(await screen.findByRole('button', { name: 'Show preview' }));
      const panel = await screen.findByRole('complementary', { name: 'Preview' });
      return { user, app, panel };
    }

    it('should ask which tasks have a folder and offer only those, beside the projects', async () => {
      const { user, app, panel } = await openWithTasks();
      expect(sentOf(app, 'preview.targets')).toContainEqual({ type: 'preview.targets', conversationId: 'c1' });

      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));

      expect(await screen.findByRole('option', { name: 'T-3 Cart' })).toBeInTheDocument();
      expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['shop', 'blog', 'T-3 Cart']);
      expect(screen.getByText('Your app')).toBeInTheDocument();
      expect(screen.getByText('Changes in progress')).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'T-3 Cart' })).toHaveAttribute('title', 'shop · T-3 Cart');
    });

    it('should ask which folders exist once, again after a reconnection, and follow the list the server pushes', async () => {
      const { user, app, panel } = await openWithTasks();
      expect(sentOf(app, 'preview.targets')).toHaveLength(1);

      act(() => app.connection.emitStatus('connecting'));
      act(() => app.connection.emitStatus('open'));
      expect(sentOf(app, 'preview.targets')).toHaveLength(2);

      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      expect(await screen.findByRole('option', { name: 'T-3 Cart' })).toBeInTheDocument();
      await user.keyboard('{Escape}');

      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: [] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await screen.findAllByRole('option');
      expect(screen.queryByRole('option', { name: 'T-3 Cart' })).not.toBeInTheDocument();
      expect(sentOf(app, 'preview.targets')).toHaveLength(2);
    });

    it('should move to the project of a task folder that is released, and remember it', async () => {
      const { user, app, panel } = await openWithTasks();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'T-3 Cart' }));
      expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop#T-3');

      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: [] }));

      await waitFor(() => expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop'));
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev' });
      expect(within(panel).getByRole('combobox', { name: 'Preview project' })).toHaveTextContent('shop');
    });

    it('should leave a task folder the server stopped as released at once, without opening it again', async () => {
      const { user, app, panel } = await openWithTasks();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'T-3 Cart' }));
      const opens = sentOf(app, 'preview.open').length;

      act(() => app.connection.emitEvent(state({ task: TASK, status: 'stopped', reason: 'released' })));

      await waitFor(() => expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop'));
      const after = sentOf(app, 'preview.open').slice(opens);
      expect(after).toEqual([{ type: 'preview.open', project: 'shop', mode: 'dev' }]);
    });

    it('should keep a remembered task folder until the server has said which folders exist', async () => {
      const user = userEvent.setup();
      const app = openConversation();
      localStorage.setItem('arc.previewTarget.c1', 'shop#T-3');
      act(() => {
        app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
        app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-3', title: 'Cart', projectName: 'shop' })] });
      });
      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop#T-3');
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop#T-3');
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', task: TASK, mode: 'dev' });
    });

    it('should fall back to the conversation project when the remembered one is gone', async () => {
      const user = userEvent.setup();
      const app = openConversation();
      localStorage.setItem('arc.previewTarget.c1', 'removed#T-9');
      act(() => {
        app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
        app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-1', title: 'Setup', projectName: 'blog' })] });
      });
      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'blog', mode: 'dev' });
    });

    it('should preview the folder of a task, with its own state', async () => {
      const { user, app, panel } = await openWithTasks();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));

      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'T-3 Cart' }));

      expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'shop', task: TASK, mode: 'dev' });
      expect(within(panel).queryByTitle(/Preview of/)).not.toBeInTheDocument();
      act(() => app.connection.emitEvent(state({ task: TASK, status: 'running', proxyPort: 5301 })));
      await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'task-t1', 5301)));
      expect(within(panel).getByTitle('Preview of shop · T-3 Cart')).toHaveAttribute('src', `http://${location.hostname}:5301/?__arc_ticket=task-t1`);
      expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop#T-3');
    });

    it('should show the refusal of a task preview only on that task', async () => {
      const { user, app, panel } = await openWithTasks();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'T-3 Cart' }));

      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', reason: 'for the project' }));
      expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', task: TASK, reason: 'for the task' }));
      expect(within(panel).getByRole('alert')).toHaveTextContent('for the task');
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'other', taskIds: [] }));
      expect(within(panel).getByRole('alert')).toBeInTheDocument();
    });
  });

  it('should ask again when the connection comes back', async () => {
    const { app } = await openPanel();
    const before = sentOf(app, 'preview.open').length;

    act(() => app.connection.emitStatus('closed'));
    act(() => app.connection.emitStatus('open'));

    expect(sentOf(app, 'preview.open')).toHaveLength(before + 1);
  });

  it('should reload the proxy iframe on preview.reload for the active target only', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'ticket-1', PROXY_PORT)));
    const initialFrame = within(panel).getByTitle('Preview of shop');
    expect(initialFrame).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=ticket-1`);
    const ticketsBefore = sentOf(app, 'preview.ticket').length;

    act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'blog' }));
    act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop', task: { conversationId: 'c1', taskId: 'T-1' } }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(ticketsBefore);

    act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop' }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(ticketsBefore + 1);
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'ticket-2', PROXY_PORT)));
    const reloadedFrame = within(panel).getByTitle('Preview of shop');
    expect(reloadedFrame).not.toBe(initialFrame);
    expect(reloadedFrame).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=ticket-2`);
  });
});
