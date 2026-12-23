import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { outputSourceKey, type PreviewRunState, type PreviewServiceState, type PreviewTask } from '@agent-remote-control/protocol/preview';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { AppHost } from '../../host/app-host.js';
import { summary } from '../../test/artifact-fixtures.js';
import { stubClipboard } from '../../test/clipboard.js';
import { fakeDesktopApi } from '../../test/fake-desktop-api.js';
import { chooseFromPreviewMenu, openPreviewMenu } from '../../test/preview-menu.js';
import { ticketAnswer } from '../../test/preview-ticket.js';
import { openConversation, type AppHarness } from '../../test/render-app.js';
import { desktopHost } from '../../test/test-host.js';

import { PREVIEW_POLL_MS } from './use-preview.js';


const DIRECT_NOTICE = 'Preview needs a direct connection. This one goes through a relay, which would slow the conversation down.';
const MIXED_CONTENT_NOTICE = 'Preview over this connection needs the page to be opened over http, or a direct remote connection.';
const PROXY_PORT = 5201;

/** A `preview.state` of a project whose one preview is `web`, unless a test says otherwise. */
function state({ project = 'shop', task, configured = true, previews = configured ? ['web'] : [], run = { status: 'stopped', reason: 'not-started' } }: {
  readonly project?: string;
  readonly task?: PreviewTask;
  readonly configured?: boolean;
  readonly previews?: string[];
  readonly run?: PreviewRunState;
} = {}): ServerEvent {
  return { type: 'preview.state', project, ...(task !== undefined && { task }), mode: 'dev', configured, previews: previews.map(name => ({ name, bundled: false })), state: run };
}

const stopped = (reason: Extract<PreviewRunState, { status: 'stopped' }>['reason']): PreviewRunState => ({ status: 'stopped', reason });

/** A running preview whose services are as given; `web` runs behind the proxy on `port` by default. */
function services(...states: PreviewServiceState[]): PreviewRunState {
  return { status: 'active', setup: [], services: states };
}

const running = (port = PROXY_PORT, name = 'web'): PreviewServiceState => ({ name, web: true, dependsOn: [], phases: ['start'], status: 'running', proxyPort: port, revision: 0 });

function failed(fields: Partial<Extract<PreviewServiceState, { status: 'failed' }>> = {}): PreviewServiceState {
  return { name: 'web', web: true, dependsOn: [], phases: ['start'], status: 'failed', phase: 'start', error: 'It stopped', ...fields };
}

/** A preview whose setup step `install` failed. */
const setupFailed = (error = 'It stopped'): PreviewRunState => ({ status: 'active', setup: [{ name: 'install', status: 'failed', error }], services: [] });

/** Answers the panel's latest reading of `source` (`setup:<step>` or `service:<name>:<phase>`) with `lines`. */
function emitOutput(app: AppHarness, source: string, lines: string[], cut = false): void {
  const watch = sentOf(app, 'preview.output.watch').findLast(command => command.type === 'preview.output.watch' && outputSourceKey(command.source) === source);
  if (watch?.type !== 'preview.output.watch') {
    throw new Error(`The panel reads no output of ${source}`);
  }
  act(() => app.connection.emitEvent({ type: 'preview.output', watchId: watch.watchId, reset: true, lines, cut }));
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

    act(() => app.connection.emitEvent(state({ run: services({ name: 'web', web: true, dependsOn: ['api'], phases: ['start'], status: 'starting', phase: 'start' }) })));

    expect(within(panel).getByRole('status')).toHaveTextContent('Starting "web"…');
    expect(within(panel).queryByRole('button', { name: /Start preview|Stop preview/ })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('should offer the commands and the variables only once the project has a recorded preview', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ configured: false })));
    expect(within(panel).queryByRole('button', { name: 'More preview options' })).not.toBeInTheDocument();

    act(() => app.connection.emitEvent(state()));
    await openPreviewMenu(user, panel);

    expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(['Preview commands', 'Variables']);
  });

  it('should ask the CEO to set up a project that has recorded no preview, through the composer', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ configured: false })));

    expect(within(panel).getByText(/This app isn't ready to preview yet/)).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Ask to set up the preview' }));

    const composer = screen.getByRole('textbox', { name: 'Message' });
    expect(composer).toHaveValue('Set up the preview of the project "shop".');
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

  it('should open the preview as soon as the server says an agent recorded the preview of its project', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ configured: false })));
    expect(within(panel).getByRole('button', { name: 'Ask to set up the preview' })).toBeInTheDocument();
    const opens = sentOf(app, 'preview.open').length;

    act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'blog', previews: [{ name: 'web', bundled: true }] }));
    expect(sentOf(app, 'preview.open')).toHaveLength(opens);

    act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'shop', previews: [{ name: 'web', bundled: true }] }));
    expect(sentOf(app, 'preview.open')).toHaveLength(opens + 1);
  });

  it('should open the preview again on a reconnection and when the server reports it stopped', async () => {
    const { app } = await openPanel();
    act(() => app.connection.emitEvent(state({ run: services(running()) })));
    expect(sentOf(app, 'preview.open')).toHaveLength(1);

    act(() => app.connection.emitStatus('connecting'));
    act(() => app.connection.emitStatus('open'));
    expect(sentOf(app, 'preview.open')).toHaveLength(2);

    act(() => app.connection.emitEvent(state({ run: stopped('idle') })));
    expect(sentOf(app, 'preview.open')).toHaveLength(3);

    act(() => app.connection.emitEvent(state({ run: stopped('changed') })));
    expect(sentOf(app, 'preview.open')).toHaveLength(4);

    act(() => app.connection.emitEvent(state({ configured: false, run: stopped('idle') })));
    act(() => app.connection.emitEvent(state({ run: stopped('shutdown') })));
    expect(sentOf(app, 'preview.open')).toHaveLength(4);
  });

  it('should show the setup step that runs, a service that waits for the ones it needs and the state of each, without the failure of a preview it does not need', async () => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ run: { status: 'active', setup: [{ name: 'install', status: 'running' }], services: [{ name: 'web', web: true, dependsOn: ['api'], phases: ['start'], status: 'waiting' }] } })));
    expect(within(panel).getAllByRole('status')[0]).toHaveTextContent('Running "install"…');

    act(() => app.connection.emitEvent(state({
      run: services(
        { name: 'db', web: false, dependsOn: [], phases: ['start'], status: 'running', revision: 0 },
        { name: 'api', web: false, dependsOn: ['db'], phases: ['start'], status: 'starting', phase: 'start' },
        { name: 'web', web: true, dependsOn: ['api'], phases: ['start'], status: 'waiting' },
        failed({ name: 'admin' }),
      ),
    })));
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(panel).getAllByRole('status')[0]).toHaveTextContent('Waiting for the services "web" needs…');
    const list = within(panel).getByRole('list', { name: 'Progress of the preview' });
    expect(within(list).getAllByRole('listitem').map(item => item.textContent)).toEqual(['dbstartRunning', 'apistartIn progress', 'webstartWaiting', 'adminstartnot needed by this appFailed']);

    act(() => app.connection.emitEvent(state({ run: stopped('idle') })));
    expect(within(panel).getByRole('status')).toHaveTextContent('Starting the preview…');
  });

  it('should reach the proxy on the host of the server address in the desktop app, and open it in the browser', async () => {
    const { user, app, panel } = await openPanel(['shop'], true, desktopHost(fakeDesktopApi({ address: { url: 'ws://127.0.0.1:4317', token: 't' } })));
    act(() => app.connection.emitEvent(state({ run: services(running()) })));

    expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', requestId: expect.any(String), project: 'shop', service: 'web', host: '127.0.0.1' }]);
    await openPreviewMenu(user, panel);
    expect(screen.getByRole('menuitem', { name: 'Open preview in your browser' })).toBeInTheDocument();
  });

  it('should show the running dev server in a sandboxed frame via a proxy ticket and reload it', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ run: services(running()) })));

    expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', requestId: expect.any(String), project: 'shop', service: 'web', host: location.hostname }]);
    expect(within(panel).getByRole('status')).toHaveTextContent('Loading preview…');

    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't1', PROXY_PORT)));

    const frame = within(panel).getByTitle('Preview of shop · web');
    expect(frame).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t1`);
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    await user.click(within(panel).getByRole('button', { name: 'Reload the page' }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(2);
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't2', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop · web')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t2`);
  });

  describe('open in a new tab', () => {
    const NEW_TAB = 'Open preview in a new tab';

    async function openRunning() {
      const opened = await openPanel();
      act(() => opened.app.connection.emitEvent(state({ run: services(running()) })));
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

      await chooseFromPreviewMenu(user, panel, NEW_TAB);
      expect(open).toHaveBeenCalledWith('', '_blank');
      expect(popup.opener).toBeNull();
      const [, newTabRequest] = requests(app);
      expect(newTabRequest!.requestId).not.toBe(frameRequest!.requestId);
      await openPreviewMenu(user, panel);
      expect(screen.getByRole('menuitem', { name: NEW_TAB })).toHaveAttribute('aria-disabled', 'true');
      await user.keyboard('{Escape}');

      await answer(app, 'fresh', newTabRequest);
      await waitFor(() => expect(popup.location.href).toBe(ticketedUrl('fresh')));
      expect(within(panel).queryByTitle('Preview of shop · web')).not.toBeInTheDocument();
      await answer(app, 't1', frameRequest);

      expect(within(panel).getByTitle('Preview of shop · web')).toHaveAttribute('src', ticketedUrl('t1'));
      await openPreviewMenu(user, panel);
      expect(screen.getByRole('menuitem', { name: NEW_TAB })).not.toHaveAttribute('aria-disabled', 'true');
      expect(popup.close).not.toHaveBeenCalled();
    });

    it('should open the ticket address on its own when no blank window is given, as in the desktop app', async () => {
      const open = rs.spyOn(window, 'open').mockReturnValue(null);
      const { user, app, panel } = await openRunning();
      await answer(app, 't1');

      await chooseFromPreviewMenu(user, panel, NEW_TAB);
      await answer(app, 'fresh');

      await waitFor(() => expect(open).toHaveBeenCalledWith(ticketedUrl('fresh'), '_blank', 'noopener'));
    });

    it('should close the blank window at once and tell the person when the server refuses the ticket', async () => {
      const popup = fakePopup();
      rs.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const { user, app, panel } = await openRunning();

      await chooseFromPreviewMenu(user, panel, NEW_TAB);
      const request = requests(app).at(-1)!;
      await act(async () => app.connection.emitEvent({ type: 'preview.refused', requestId: request.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' }));

      expect(popup.close).toHaveBeenCalled();
      expect(popup.location.href).toBe('');
      expect(await screen.findByText('This preview is not running', { selector: '[data-sonner-toast] *' })).toBeInTheDocument();
      await openPreviewMenu(user, panel);
      expect(screen.getByRole('menuitem', { name: NEW_TAB })).not.toHaveAttribute('aria-disabled', 'true');
    });

    it('should close the blank window when no ticket arrives', async () => {
      const popup = fakePopup();
      rs.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
      const { user, app, panel } = await openRunning();
      await answer(app, 't1');
      await openPreviewMenu(user, panel);
      const item = screen.getByRole('menuitem', { name: NEW_TAB });
      rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        act(() => item.click());

        await act(() => rs.advanceTimersByTimeAsync(10_000));
      } finally {
        rs.useRealTimers();
      }

      expect(popup.close).toHaveBeenCalled();
      expect(popup.location.href).toBe('');
      await openPreviewMenu(user, panel);
      expect(screen.getByRole('menuitem', { name: NEW_TAB })).not.toHaveAttribute('aria-disabled', 'true');
    });
  });

  describe('the page of the frame', () => {
    const origin = `http://${location.hostname}:${PROXY_PORT}`;
    const ticketedUrl = (path: string) => `${origin}${path}`;

    async function openFrame(previews?: string[]) {
      const opened = await openPanel();
      act(() => opened.app.connection.emitEvent(state({ previews, run: services(running(PROXY_PORT, previews?.[0] ?? 'web'), ...(previews === undefined ? [] : [running(5301, previews[1])])) })));
      await act(async () => opened.app.connection.emitEvent(ticketAnswer(opened.app.connection, 't1', PROXY_PORT)));
      return opened;
    }
    const frameOf = (panel: HTMLElement, name = 'web') => within(panel).getByTitle(`Preview of shop · ${name}`) as HTMLIFrameElement;
    const report = (frame: HTMLIFrameElement, path: string, canGoBack = true) =>
      act(() => window.dispatchEvent(new MessageEvent('message', { origin, source: frame.contentWindow, data: { arcPreview: 1, type: 'page.at', path, canGoBack } })));
    const address = (panel: HTMLElement) => within(panel).getByRole('textbox', { name: 'Page address' });
    const answer = (app: AppHarness, ticket: string, port = PROXY_PORT) => act(async () => app.connection.emitEvent(ticketAnswer(app.connection, ticket, port)));

    it('should show the address the page reports and ask the page to go back', async () => {
      const { user, panel } = await openFrame();
      const frame = frameOf(panel);
      const post = rs.spyOn(frame.contentWindow!, 'postMessage');
      expect(within(panel).getByRole('button', { name: 'Back' })).toBeDisabled();

      report(frame, '/cart?step=2');
      await user.click(within(panel).getByRole('button', { name: 'Back' }));

      expect(address(panel)).toHaveValue('/cart?step=2');
      expect(post).toHaveBeenCalledWith({ arcPreview: 1, type: 'page.back' }, origin);
      expect(frameOf(panel)).toBe(frame);
    });

    it('should keep the page when it is reloaded and when the server asks for a reload', async () => {
      const { user, app, panel } = await openFrame();
      report(frameOf(panel), '/cart');

      await user.click(within(panel).getByRole('button', { name: 'Reload the page' }));
      await answer(app, 't2');
      expect(frameOf(panel)).toHaveAttribute('src', ticketedUrl('/cart?__arc_ticket=t2'));

      act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop' }));
      await answer(app, 't3');
      expect(frameOf(panel)).toHaveAttribute('src', ticketedUrl('/cart?__arc_ticket=t3'));
    });

    it('should load the address the person types', async () => {
      const { user, app, panel } = await openFrame();

      await user.clear(address(panel));
      await user.type(address(panel), 'orders/7{Enter}');
      await answer(app, 't2');

      expect(frameOf(panel)).toHaveAttribute('src', ticketedUrl('/orders/7?__arc_ticket=t2'));
      expect(address(panel)).toHaveValue('/orders/7');
    });

    it('should open the page shown in a new tab', async () => {
      const open = rs.spyOn(window, 'open').mockReturnValue(null);
      const { user, app, panel } = await openFrame();
      report(frameOf(panel), '/cart');

      await chooseFromPreviewMenu(user, panel, 'Open preview in a new tab');
      await answer(app, 'fresh');

      await waitFor(() => expect(open).toHaveBeenCalledWith(ticketedUrl('/cart?__arc_ticket=fresh'), '_blank', 'noopener'));
    });

    it('should start another preview at its root', async () => {
      const { user, app, panel } = await openFrame(['store', 'admin']);
      report(frameOf(panel, 'store'), '/cart');

      await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
      await user.click(await screen.findByRole('option', { name: 'admin' }));
      await answer(app, 'a1', 5301);

      expect(frameOf(panel, 'admin')).toHaveAttribute('src', `http://${location.hostname}:5301/?__arc_ticket=a1`);
      expect(address(panel)).toHaveValue('/');
    });
  });

  it('should request a fresh proxy ticket when the preview leaves running and starts again on the same port', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ run: services(running()) })));
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't1', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop · web')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t1`);

    act(() => app.connection.emitEvent(state({ run: stopped('idle') })));
    act(() => app.connection.emitEvent(state({ run: services(running()) })));

    expect(sentOf(app, 'preview.ticket')).toHaveLength(2);
    expect(within(panel).queryByTitle('Preview of shop · web')).not.toBeInTheDocument();
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't2', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop · web')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t2`);
  });

  it('should show why the ticket was refused and ask for another when the person tries again', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ run: services(running()) })));
    const [request] = sentOf(app, 'preview.ticket') as Extract<ClientCommand, { type: 'preview.ticket' }>[];

    await act(async () => app.connection.emitEvent({ type: 'preview.refused', requestId: request!.requestId, project: 'shop', mode: 'dev', reason: 'This preview is not running' }));

    expect(within(panel).getByRole('alert')).toHaveTextContent('This preview is not running');
    expect(within(panel).queryByRole('status')).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(2);
    expect(within(panel).getByRole('status')).toHaveTextContent('Loading preview…');
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't2', PROXY_PORT)));
    expect(within(panel).getByTitle('Preview of shop · web')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t2`);
  });

  it('should say when no ticket arrives', async () => {
    const { app, panel } = await openPanel();
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      act(() => app.connection.emitEvent(state({ run: services(running()) })));

      await act(() => rs.advanceTimersByTimeAsync(10_000));
    } finally {
      rs.useRealTimers();
    }

    expect(within(panel).getByRole('alert')).toHaveTextContent('The preview did not answer. Try again.');
  });

  it('should explain a failure in plain words, open its log to read and copy, and let the user try again', async () => {
    const { user, app, panel } = await openPanel();
    const writeText = rs.fn(async () => undefined);
    stubClipboard({ secure: true, writeText });

    act(() => app.connection.emitEvent(state({ run: services(failed({ error: 'The service stopped with exit code 1' })) })));
    emitOutput(app, 'service:web:start', ['first line', 'error: port in use'], true);

    expect(within(panel).getByRole('alert')).toHaveTextContent('"web" failed.');
    expect(within(panel).getByText('The service stopped with exit code 1')).toBeInTheDocument();
    expect(within(panel).getByText('The beginning of the log was cut.')).toBeInTheDocument();
    expect(within(panel).getByRole('log', { name: 'Log of web' })).toHaveTextContent('first line error: port in use');
    await user.click(within(panel).getByRole('button', { name: 'Copy the log' }));
    expect(writeText).toHaveBeenCalledWith('first line\nerror: port in use');
    expect(within(panel).getByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(sentOf(app, 'preview.retry')).toEqual([{ type: 'preview.retry', project: 'shop', mode: 'dev' }]);
  });

  it('should stop reading an output once the panel is hidden, and read it again when shown', async () => {
    const { user, app } = await openPanel();
    act(() => app.connection.emitEvent(state({ run: services(failed()) })));
    const [first] = sentOf(app, 'preview.output.watch');

    await user.click(screen.getByRole('button', { name: 'Hide preview' }));
    await user.click(screen.getByRole('button', { name: 'Show preview' }));

    expect(sentOf(app, 'preview.output.unwatch')).toEqual([{ type: 'preview.output.unwatch', watchId: first.type === 'preview.output.watch' ? first.watchId : '' }]);
    expect(sentOf(app, 'preview.output.watch')).toHaveLength(2);
  });

  it('should say when the log could not be copied', async () => {
    const { user, app, panel } = await openPanel();
    stubClipboard({ secure: false });
    act(() => app.connection.emitEvent(state({ run: services(failed()) })));
    emitOutput(app, 'service:web:start', ['boom']);

    await user.click(within(panel).getByRole('button', { name: 'Copy the log' }));

    expect(within(panel).getByText(/Could not copy\. Select the log/)).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Copy the log' })).toBeInTheDocument();
  });

  it.each([
    ['setup step', setupFailed(), 'The setup step "install" failed.', 'setup:install', 'Log of install'],
    ['cleanup', services(failed({ phases: ['cleanup', 'start'], phase: 'cleanup' })), 'Cleaning up "web" failed.', 'service:web:cleanup', 'Log of web'],
    ['preparation', services(failed({ phases: ['prepare', 'start'], phase: 'prepare' })), 'Preparing "web" failed.', 'service:web:prepare', 'Log of web'],
    ['build', services(failed({ phases: ['build'], phase: 'build' })), 'Building "web" failed.', 'service:web:build', 'Log of web'],
  ] as const)('should name the %s that failed and open its log', async (_name, run, text, source, log) => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ run })));
    emitOutput(app, source, ['boom']);

    expect(within(panel).getByRole('alert')).toHaveTextContent(text);
    expect(within(panel).getByRole('log', { name: log })).toHaveTextContent('boom');
  });

  it('should open the failure that caused the others, and another failure on demand', async () => {
    const { user, app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({
      run: services(
        failed({ name: 'db', web: false, error: 'The service stopped with exit code 1 before it was ready' }),
        failed({ dependsOn: ['db'], error: 'The "db" service it needs did not start', code: 'preview.dependencyFailed', params: { dependency: 'db' } }),
        { name: 'admin', web: true, dependsOn: [], phases: ['start'], status: 'running', proxyPort: 5301, revision: 0 },
      ),
    })));
    emitOutput(app, 'service:db:start', ['port 5432 is taken']);

    expect(within(panel).getByRole('alert')).toHaveTextContent('"db" failed.');
    expect(within(panel).getByText('The service stopped with exit code 1 before it was ready')).toBeInTheDocument();
    expect(within(panel).getByRole('log', { name: 'Log of db' })).toHaveTextContent('port 5432 is taken');
    expect(within(panel).queryByText('The "db" service it needs did not start')).not.toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: /^webstart/ }));
    expect(within(panel).getByText('The "db" service it needs did not start')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: /^dbstart/ }));
    expect(sentOf(app, 'preview.output.unwatch')).toContainEqual({ type: 'preview.output.unwatch', watchId: expect.any(String) });
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(sentOf(app, 'preview.retry')).toEqual([{ type: 'preview.retry', project: 'shop', mode: 'dev' }]);
  });

  it('should keep showing a running preview under the failure of a service it needs, with a way to start it again', async () => {
    const { user, app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({
      run: services(
        failed({ name: 'db', web: false, error: 'The service stopped with exit code 1' }),
        { name: 'api', web: false, dependsOn: ['db'], phases: ['start'], status: 'running', revision: 0 },
        { ...running(), dependsOn: ['api'] },
        failed({ name: 'admin', error: 'The service stopped' }),
      ),
    })));
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't1', PROXY_PORT)));

    expect(within(panel).getByTitle('Preview of shop · web')).toBeInTheDocument();
    expect(within(panel).getByRole('alert')).toHaveTextContent('The app is running, but a service it needs stopped.');
    expect(within(within(panel).getByRole('list', { name: 'Progress of the preview' })).getAllByRole('listitem').map(item => item.textContent)).toEqual([expect.stringMatching(/^dbstart/)]);
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(sentOf(app, 'preview.retry')).toEqual([{ type: 'preview.retry', project: 'shop', mode: 'dev' }]);
  });

  it.each([
    ['runs again', { name: 'install', status: 'running' }, 'status', 'Running "install"…'],
    ['failed', { name: 'install', status: 'failed', error: 'exit 1' }, 'alert', 'The setup step "install" failed.'],
  ] as const)('should say above a running preview that its setup step %s', async (_name, step, role, text) => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ run: { status: 'active', setup: [step], services: [running()] } })));
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't1', PROXY_PORT)));

    expect(within(panel).getByTitle('Preview of shop · web')).toBeInTheDocument();
    expect(within(panel).getByRole(role)).toHaveTextContent(text);
  });

  it('should offer to update the dependencies of a running preview once they changed, keeping it shown', async () => {
    const { user, app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ run: { status: 'active', setup: [], services: [running()], dependenciesChanged: true } })));
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 't1', PROXY_PORT)));

    expect(within(panel).getByTitle('Preview of shop · web')).toBeInTheDocument();
    expect(within(panel).getByRole('status')).toHaveTextContent('The app\'s dependencies changed since its setup ran.');
    await user.click(within(panel).getByRole('button', { name: 'Update dependencies' }));
    expect(sentOf(app, 'preview.retry')).toEqual([{ type: 'preview.retry', project: 'shop', mode: 'dev' }]);
  });

  it('should show a running preview alone when only a service it does not need failed', async () => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ run: services(running(), failed({ name: 'admin' })) })));

    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(panel).queryByText('The app is running, but a service it needs stopped.')).not.toBeInTheDocument();
  });

  it('should ask the CEO to fix a failure through the composer, with the log in the message', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ run: setupFailed('The setup step "install" stopped with exit code 1') })));
    emitOutput(app, 'setup:install', ['ERR_PNPM_NO_LOCKFILE']);

    await user.click(within(panel).getByRole('button', { name: 'Request a fix' }));

    const composer = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    expect(composer.value).toContain('The preview "web" of the project "shop" failed while running the setup step "install".');
    expect(composer.value).toContain('ERR_PNPM_NO_LOCKFILE');
    expect(composer.value).toContain('Fix the preview "web" of the project "shop" and show it again.');
    expect(composer).toHaveFocus();
  });

  it('should show a failure that left no output, and why the server would not give an output', async () => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ run: services(failed({ error: 'The preview could not start: no port' })) })));

    expect(within(panel).getByText('The preview could not start: no port')).toBeInTheDocument();
    expect(within(panel).getByText('No output yet.')).toBeInTheDocument();
    expect(within(panel).queryByRole('log')).not.toBeInTheDocument();
    const watch = sentOf(app, 'preview.output.watch').at(-1)!;
    act(() => app.connection.emitEvent({ type: 'preview.output.refused', watchId: watch.type === 'preview.output.watch' ? watch.watchId : '', reason: 'x', code: 'preview.tooManyWatches', params: { max: 4 } }));
    expect(within(panel).getAllByRole('alert').at(-1)).toHaveTextContent('At most 4 outputs can be read at once');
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
    act(() => app.connection.emitEvent(state({ project: 'blog', run: services(running(5301)) })));

    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(panel).queryByTitle('Preview of shop · web')).not.toBeInTheDocument();
  });

  describe('a project with several previews', () => {
    const SEVERAL = { previews: ['store', 'admin'] };

    it('should show the first preview, and open the one the person picks, which the server keeps', async () => {
      const { user, app, panel } = await openPanel();
      act(() => app.connection.emitEvent(state({ ...SEVERAL, run: services({ name: 'api', web: false, dependsOn: ['db'], phases: ['start'], status: 'running', revision: 0 }, running(PROXY_PORT, 'store')) })));
      expect(sentOf(app, 'preview.ticket').at(-1)).toMatchObject({ service: 'store' });

      await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
      await user.click(await screen.findByRole('option', { name: 'admin' }));

      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
      expect(sentOf(app, 'preview.choose')).toEqual([{ type: 'preview.choose', conversationId: 'c1', project: 'shop', service: 'admin' }]);
      expect(within(panel).getByRole('status')).toHaveTextContent('Starting the preview…');
      act(() => app.connection.emitEvent(state({ ...SEVERAL, run: services(running(PROXY_PORT, 'store'), running(5301, 'admin')) })));
      await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'a1', 5301)));
      expect(within(panel).getByTitle('Preview of shop · admin')).toHaveAttribute('src', `http://${location.hostname}:5301/?__arc_ticket=a1`);
    });

    it('should ask the server for the choices of the conversation when the panel opens, and open the one it answers', async () => {
      const { app, panel } = await openPanel();
      expect(sentOf(app, 'preview.choices')).toEqual([{ type: 'preview.choices', conversationId: 'c1' }]);

      act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
      act(() => app.connection.emitEvent(state({ ...SEVERAL })));

      expect(within(panel).getByRole('combobox', { name: 'Preview app' })).toHaveTextContent('admin');
    });

    it('should ignore the choices of another conversation', async () => {
      const { app } = await openPanel();

      act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c2', choices: { shop: 'admin' } }));

      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev' });
    });

    it('should ask for the choices again when the connection comes back', async () => {
      const { app } = await openPanel();

      act(() => app.connection.emitStatus('closed'));
      act(() => app.connection.emitStatus('open'));

      expect(sentOf(app, 'preview.choices')).toHaveLength(2);
    });

    it('should open the preview the server says was chosen, and the first one when the chosen one is not offered', async () => {
      const { app, panel } = await openPanel();
      act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'old' } }));
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'old' });

      act(() => app.connection.emitEvent(state({ ...SEVERAL })));
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev' });
      expect(within(panel).getByRole('combobox', { name: 'Preview app' })).toHaveTextContent('store');

      act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));

      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
    });

    it('should stop asking for a preview the server says the project does not have, and open the first one', async () => {
      const { app } = await openPanel();
      act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });

      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', mode: 'dev', service: 'admin', reason: 'Project "shop" has no preview named "admin"', code: 'preview.unknownService', params: { project: 'shop', service: 'admin' } }));

      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev' });
    });

    it('should stop asking for a preview the server refuses to choose, and show the first one', async () => {
      const { user, app, panel } = await openPanel();
      act(() => app.connection.emitEvent(state({ ...SEVERAL })));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
      await user.click(await screen.findByRole('option', { name: 'admin' }));
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });

      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', service: 'admin', reason: 'Project "shop" has no preview named "admin"', code: 'preview.unknownService', params: { project: 'shop', service: 'admin' } }));

      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev' });
      expect(within(panel).getByRole('combobox', { name: 'Preview app' })).toHaveTextContent('store');
    });

    it('should ask for a refused preview again once the project offers it again', async () => {
      const { user, app, panel } = await openPanel();
      act(() => app.connection.emitEvent(state({ ...SEVERAL })));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
      await user.click(await screen.findByRole('option', { name: 'admin' }));
      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', mode: 'dev', service: 'admin', reason: 'gone', code: 'preview.unknownService' }));
      act(() => app.connection.emitEvent(state({ previews: ['store'] })));

      act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));
      act(() => app.connection.emitEvent(state({ ...SEVERAL })));

      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
    });

    it('should ask for a preview again once the person picks it after the server refused it', async () => {
      const { user, app, panel } = await openPanel();
      act(() => app.connection.emitEvent(state({ ...SEVERAL })));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
      await user.click(await screen.findByRole('option', { name: 'admin' }));
      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', mode: 'dev', service: 'admin', reason: 'gone', code: 'preview.unknownService' }));
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev' });

      await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
      await user.click(await screen.findByRole('option', { name: 'admin' }));

      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
    });

    it('should offer no choice for a project with one preview', async () => {
      const { app, panel } = await openPanel();
      act(() => app.connection.emitEvent(state()));

      expect(within(panel).queryByRole('combobox', { name: 'Preview app' })).not.toBeInTheDocument();
    });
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
    expect(screen.queryByTitle('Preview of shop · web')).not.toBeInTheDocument();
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
      act(() => app.connection.emitEvent(state({ run: services(running()) })));
      await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'v6', PROXY_PORT)));

      expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', requestId: expect.any(String), project: 'shop', service: 'web', host: '[::1]' }]);
      expect(within(panel).getByTitle('Preview of shop · web')).toHaveAttribute('src', `http://[::1]:${PROXY_PORT}/?__arc_ticket=v6`);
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

      act(() => app.connection.emitEvent(state({ task: TASK, run: stopped('released') })));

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
      act(() => app.connection.emitEvent(state({ run: services(running()) })));

      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'T-3 Cart' }));

      expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'shop', task: TASK, mode: 'dev' });
      expect(within(panel).queryByTitle(/Preview of/)).not.toBeInTheDocument();
      act(() => app.connection.emitEvent(state({ task: TASK, run: services(running(5301)) })));
      await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'task-t1', 5301)));
      expect(within(panel).getByTitle('Preview of shop · T-3 Cart · web')).toHaveAttribute('src', `http://${location.hostname}:5301/?__arc_ticket=task-t1`);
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
    act(() => app.connection.emitEvent(state({ run: services(running()) })));
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'ticket-1', PROXY_PORT)));
    const initialFrame = within(panel).getByTitle('Preview of shop · web');
    expect(initialFrame).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=ticket-1`);
    const ticketsBefore = sentOf(app, 'preview.ticket').length;

    act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'blog' }));
    act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop', task: { conversationId: 'c1', taskId: 'T-1' } }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(ticketsBefore);

    act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop' }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(ticketsBefore + 1);
    await act(async () => app.connection.emitEvent(ticketAnswer(app.connection, 'ticket-2', PROXY_PORT)));
    const reloadedFrame = within(panel).getByTitle('Preview of shop · web');
    expect(reloadedFrame).not.toBe(initialFrame);
    expect(reloadedFrame).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=ticket-2`);
  });
});
