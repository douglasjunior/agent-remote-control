import type { OfferedPreview, PreviewMode, PreviewRunState, PreviewServiceState, PreviewTask } from '@agent-remote-control/protocol/preview';
import {
  decodePreviewFrame,
  encodePreviewFrame,
  PREVIEW_FRAME_TYPES as FRAME,
  type PreviewFrameType,
} from '@agent-remote-control/protocol/preview-frames';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { summary } from '../../test/artifact-fixtures.js';
import type { FakePreviewChannel } from '../../test/fake-server-connection.js';
import { chooseFromPreviewMenu, openPreviewMenu } from '../../test/preview-menu.js';
import { openConversation, type AppHarness } from '../../test/render-app.js';

import { PROBE_LIMIT_MS } from './use-tunnel-preview.js';


const ORIGIN = 'https://preview.example.com';
const DIRECT_NOTICE = 'Preview needs a direct connection. This one goes through a relay, which would slow the conversation down.';
const NOT_SET_UP_NOTICE = 'Remote preview is not set up on this server. Its administrator sets P2P_PREVIEW_ORIGIN.';
const HOST_FAILED_NOTICE = 'Could not ask this server whether it shows previews.';

/** A `preview.state` of a project whose one preview is `web`, bundled unless a test says otherwise. */
function state({ task, mode = 'bundled', configured = true, previews = configured ? [{ name: 'web', bundled: true }] : [], run = { status: 'stopped', reason: 'not-started' } }: {
  readonly task?: PreviewTask;
  readonly mode?: PreviewMode;
  readonly configured?: boolean;
  readonly previews?: OfferedPreview[];
  readonly run?: PreviewRunState;
} = {}): ServerEvent {
  return { type: 'preview.state', project: 'shop', ...(task !== undefined && { task }), mode, configured, previews, state: run };
}

const web = (service: PreviewServiceState): PreviewRunState => ({ status: 'active', setup: [], services: [service] });
const builtRevision = (revision: number): PreviewRunState => web({ name: 'web', web: true, dependsOn: [], phases: ['start'], status: 'running', revision });

const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const fromHost = (channel: FakePreviewChannel, type: PreviewFrameType, requestId = 0, payload?: Uint8Array | object) =>
  act(() => channel.handlers.onFrame(buffer(encodePreviewFrame(type, requestId, payload))));

function stubConfig(config: unknown, ok = true) {
  rs.stubGlobal('fetch', rs.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => config })));
}

async function openRemote(config: unknown = { origin: ORIGIN }) {
  stubConfig(config);
  const user = userEvent.setup();
  const app = openConversation();
  act(() => app.connection.emitTransport('webrtc'));
  act(() => {
    app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
    app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'T-3', title: 'Cart', projectName: 'shop' })] });
  });
  await user.click(await screen.findByRole('button', { name: 'Show preview' }));
  return { user, app, panel: await screen.findByRole('complementary', { name: 'Preview' }) };
}

const channelOf = (app: AppHarness) => app.connection.previewChannels.at(-1)!;
const sentTypes = (channel: FakePreviewChannel) => channel.sent.map(frame => decodePreviewFrame(frame)!.type);
const sentOf = (app: AppHarness, type: string) => app.connection.sent.filter(command => command.type === type);

/** Runs the project's preview and brings the connection to the point the host serves it over a path of the given kind. */
async function connect(app: AppHarness, path: 'direct' | 'relay' | 'unknown' = 'direct') {
  act(() => app.connection.emitEvent(state({ run: builtRevision(1) })));
  await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));
  const channel = channelOf(app);
  act(() => channel.handlers.onOpen());
  await fromHost(channel, FRAME.ready);
  act(() => channel.handlers.onPath(path));
  return channel;
}

describe('TunnelPreview', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  describe('before a preview can show', () => {
    it('should say when the server shows no previews', async () => {
      const { panel } = await openRemote({ origin: null });

      expect(await within(panel).findByText(NOT_SET_UP_NOTICE)).toBeInTheDocument();
    });

    it('should say so when the request for the configuration cannot be made', async () => {
      rs.stubGlobal('fetch', rs.fn(async () => {
        throw new Error('offline');
      }));
      const user = userEvent.setup();
      const app = openConversation();
      act(() => app.connection.emitTransport('webrtc'));
      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(await screen.findByText(HOST_FAILED_NOTICE)).toBeInTheDocument();
    });

    it('should take a configuration without a host as none', async () => {
      const { panel } = await openRemote({});

      expect(await within(panel).findByText(NOT_SET_UP_NOTICE)).toBeInTheDocument();
    });

    it('should show the failure when the server cannot say', async () => {
      stubConfig({}, false);
      const user = userEvent.setup();
      const app = openConversation();
      act(() => app.connection.emitTransport('webrtc'));
      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(await screen.findByText(HOST_FAILED_NOTICE)).toBeInTheDocument();
    });

    it('should open the bundled preview and show the build while it runs, with no start or stop button', async () => {
      const { app, panel } = await openRemote();
      await waitFor(() => expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'shop', mode: 'bundled' }));

      act(() => app.connection.emitEvent(state({ run: web({ name: 'web', web: true, dependsOn: [], phases: ['build'], status: 'starting', phase: 'build' }) })));

      expect(within(panel).getByRole('status')).toHaveTextContent('Building "web"…');
      expect(within(panel).queryByRole('button', { name: /start preview|Stop preview/i })).not.toBeInTheDocument();
      expect(within(panel).queryByRole('textbox')).not.toBeInTheDocument();
    });

    it('should offer the commands and variables only once the project has a recorded preview', async () => {
      const { user, app, panel } = await openRemote();
      await waitFor(() => expect(sentOf(app, 'preview.open')).toHaveLength(1));
      act(() => app.connection.emitEvent(state({ configured: false })));
      await openPreviewMenu(user, panel);
      expect(screen.queryByRole('menuitem', { name: 'Variables' })).not.toBeInTheDocument();

      act(() => app.connection.emitEvent(state()));

      expect(screen.getByRole('menuitem', { name: 'Variables' })).toBeInTheDocument();
      expect(screen.getByRole('menuitemcheckbox', { name: 'Live reload' })).not.toBeChecked();
      expect(screen.queryByRole('menuitem', { name: 'Build again' })).not.toBeInTheDocument();
    });

    it('should ask to set up a project that has no preview, in the chat', async () => {
      const { user, app, panel } = await openRemote();
      act(() => app.connection.emitEvent(state({ configured: false })));

      await user.click(within(panel).getByRole('button', { name: 'Ask to set up the preview' }));

      expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('Set up the preview of the project "shop".');
    });

    it('should show the build that failed and the refusal of the server', async () => {
      const { app, panel } = await openRemote();

      act(() => app.connection.emitEvent(state({ run: web({ name: 'web', web: true, dependsOn: [], phases: ['build'], status: 'failed', phase: 'build', error: 'The build stopped with exit code 2' }) })));
      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', mode: 'bundled', reason: 'no build command' }));

      const watch = app.connection.sent.findLast(command => command.type === 'preview.output.watch');
      expect(watch).toEqual({ type: 'preview.output.watch', watchId: expect.any(String), project: 'shop', mode: 'bundled', source: { kind: 'service', service: 'web', phase: 'build' } });
      act(() => app.connection.emitEvent({ type: 'preview.output', watchId: watch?.type === 'preview.output.watch' ? watch.watchId : '', reset: true, lines: ['error TS2322'], cut: false }));

      expect(within(panel).getAllByRole('alert')[1]).toHaveTextContent('Building "web" failed.');
      expect(within(panel).getByText('The build stopped with exit code 2')).toBeInTheDocument();
      expect(within(panel).getByRole('log', { name: 'Log of web' })).toHaveTextContent('error TS2322');
      expect(within(panel).getAllByRole('alert')[0]).toHaveTextContent('no build command');
    });

    it('should say which setup step runs, then that the preview builds', async () => {
      const { app, panel } = await openRemote();

      act(() => app.connection.emitEvent(state({ run: { status: 'active', setup: [{ name: 'install', status: 'running' }], services: [{ name: 'web', web: true, dependsOn: [], phases: ['build'], status: 'waiting' }] } })));
      expect(within(panel).getByRole('status')).toHaveTextContent('Running "install"…');

      act(() => app.connection.emitEvent(state({ run: web({ name: 'web', web: true, dependsOn: [], phases: ['build'], status: 'starting', phase: 'build' }) })));
      expect(within(panel).getByRole('status')).toHaveTextContent('Building "web"…');
    });

    it('should say there is no project yet', async () => {
      stubConfig({ origin: ORIGIN });
      const user = userEvent.setup();
      const app = openConversation();
      act(() => app.connection.emitTransport('webrtc'));
      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(await screen.findByText('No app yet')).toBeInTheDocument();
    });

    describe('a project with an app that has no build', () => {
      const SHOP = [{ name: 'web', bundled: true }, { name: 'admin', bundled: false }];
      const NOTE = '"admin" has no build, so it opens with live reload and may take longer to load.';
      const running = (name: string): PreviewRunState => web({ name, web: true, dependsOn: [], phases: ['start'], status: 'running', revision: 1 });

      it('should list it too, and open it with live reload when the person picks it, saying so', async () => {
        const { user, app, panel } = await openRemote();
        act(() => app.connection.emitEvent(state({ previews: SHOP })));

        await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
        await user.click(await screen.findByRole('option', { name: /admin/ }));

        expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
        expect(within(panel).getByText(NOTE)).toBeInTheDocument();
        await openPreviewMenu(user, panel);
        expect(screen.getByRole('menuitem', { name: 'Preview commands' })).toBeInTheDocument();
        await user.keyboard('{Escape}');
        act(() => app.connection.emitEvent(state({ mode: 'dev', previews: SHOP })));
        expect(within(panel).getByRole('status')).toHaveTextContent('Starting the preview…');
        expect(within(panel).getByText(NOTE)).toBeInTheDocument();
        act(() => app.connection.emitEvent(state({ mode: 'dev', previews: SHOP, run: running('admin') })));
        expect(within(panel).getByRole('status')).toHaveTextContent('Connecting to the host…');
        expect(within(panel).getByText(NOTE)).toBeInTheDocument();
      });

      it('should open the one chosen earlier with live reload once the server says it has no build', async () => {
        const { app, panel } = await openRemote();
        act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));
        await waitFor(() => expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'bundled', service: 'admin' }));

        act(() => app.connection.emitEvent(state({ previews: SHOP })));

        expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
        expect(within(panel).getByRole('combobox', { name: 'Preview app' })).toHaveTextContent('admin');
      });

      it('should open it with live reload on Try again after the server refused the first opening', async () => {
        const { user, app, panel } = await openRemote();
        act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));
        await waitFor(() => expect(sentOf(app, 'preview.open').at(-1)).toMatchObject({ mode: 'bundled', service: 'admin' }));
        act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', mode: 'bundled', service: 'admin', reason: 'The folder is being released', code: 'preview.releasing' }));

        await user.click(within(panel).getByRole('button', { name: 'Try again' }));
        expect(sentOf(app, 'preview.retry')).toEqual([{ type: 'preview.retry', project: 'shop', mode: 'bundled', service: 'admin' }]);
        act(() => app.connection.emitEvent(state({ previews: SHOP })));

        expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'dev', service: 'admin' });
      });

      it.each([
        ['the news of the recording', { type: 'preview.changed', project: 'shop', previews: [{ name: 'web', bundled: true }, { name: 'admin', bundled: true }] }],
        ['the stop of its run', state({ mode: 'dev', previews: [{ name: 'web', bundled: true }, { name: 'admin', bundled: true }], run: { status: 'stopped', reason: 'changed' } })],
      ] as [string, ServerEvent][])('should open only the build once it gains one, from %s', async (_name, event) => {
        const { app, panel } = await openRemote();
        act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));
        act(() => app.connection.emitEvent(state({ previews: SHOP })));
        act(() => app.connection.emitEvent(state({ mode: 'dev', previews: SHOP, run: running('admin') })));
        const opens = sentOf(app, 'preview.open').length;

        act(() => app.connection.emitEvent(event));

        expect(sentOf(app, 'preview.open').slice(opens)).toEqual([{ type: 'preview.open', project: 'shop', mode: 'bundled', service: 'admin' }]);
        expect(within(panel).queryByText(NOTE)).not.toBeInTheDocument();
      });

      it('should open an app that loses its build with live reload only', async () => {
        const { app } = await openRemote();
        act(() => app.connection.emitEvent(state({ run: builtRevision(1) })));
        const opens = sentOf(app, 'preview.open').length;

        act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'shop', previews: [{ name: 'web', bundled: false }] }));

        expect(sentOf(app, 'preview.open').slice(opens)).toEqual([{ type: 'preview.open', project: 'shop', mode: 'dev' }]);
      });

      it('should open a project recorded while another was shown with what it offers now', async () => {
        const { user, app, panel } = await openRemote();
        await waitFor(() => expect(sentOf(app, 'preview.open')).toHaveLength(1));
        act(() => app.connection.emitEvent({ type: 'preview.changed', project: 'blog', previews: [{ name: 'admin', bundled: false }] }));
        expect(sentOf(app, 'preview.open')).toHaveLength(1);

        await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
        await user.click(await screen.findByRole('option', { name: 'blog' }));

        expect(sentOf(app, 'preview.open').slice(1)).toEqual([{ type: 'preview.open', project: 'blog', mode: 'dev' }]);
      });

      it('should keep live reload on for it, and go back to the build with an app that has one', async () => {
        const { user, app, panel } = await openRemote();
        act(() => app.connection.emitEvent({ type: 'preview.choices', conversationId: 'c1', choices: { shop: 'admin' } }));
        act(() => app.connection.emitEvent(state({ previews: SHOP })));
        act(() => app.connection.emitEvent(state({ mode: 'dev', previews: SHOP, run: running('admin') })));

        await openPreviewMenu(user, panel);
        const live = screen.getByRole('menuitemcheckbox', { name: 'Live reload', checked: true });
        expect(live).toHaveAttribute('aria-disabled', 'true');
        expect(live).toHaveAccessibleDescription('This app has no build, so it stays on.');
        expect(screen.queryByRole('menuitem', { name: 'Build again' })).not.toBeInTheDocument();
        await user.keyboard('{Escape}');

        await user.click(within(panel).getByRole('combobox', { name: 'Preview app' }));
        await user.click(await screen.findByRole('option', { name: 'web' }));

        expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'bundled', service: 'web' });
        expect(within(panel).queryByText(NOTE)).not.toBeInTheDocument();
        await openPreviewMenu(user, panel);
        expect(screen.getByRole('menuitemcheckbox', { name: 'Live reload', checked: false })).not.toHaveAttribute('aria-disabled', 'true');
      });
    });

    it('should let the person leave live reload when the server refuses it', async () => {
      const { user, app, panel } = await openRemote();
      await waitFor(() => expect(sentOf(app, 'preview.open')).toHaveLength(1));
      act(() => app.connection.emitEvent(state()));
      await chooseFromPreviewMenu(user, panel, 'Live reload', 'menuitemcheckbox');
      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', mode: 'dev', reason: 'busy' }));

      await user.click(screen.getByRole('menuitemcheckbox', { name: 'Live reload', checked: true }));

      expect(screen.getByRole('menuitemcheckbox', { name: 'Live reload', checked: false })).toBeInTheDocument();
      expect(sentOf(app, 'preview.open').at(-1)).toEqual({ type: 'preview.open', project: 'shop', mode: 'bundled' });
    });

    it('should switch to the dev server with live reload', async () => {
      const { user, app, panel } = await openRemote();

      await waitFor(() => expect(sentOf(app, 'preview.open')).toHaveLength(1));
      act(() => app.connection.emitEvent(state()));
      await chooseFromPreviewMenu(user, panel, 'Live reload', 'menuitemcheckbox');
      await waitFor(() => expect(sentOf(app, 'preview.open')).toContainEqual({ type: 'preview.open', project: 'shop', mode: 'dev' }));
      act(() => app.connection.emitEvent(state({ mode: 'dev' })));
      act(() => app.connection.emitEvent(state({ mode: 'dev', run: web({ name: 'web', web: true, dependsOn: [], phases: ['start'], status: 'starting', phase: 'start' }) })));

      expect(within(panel).getByRole('status')).toHaveTextContent('Starting "web"…');
    });
  });

  describe('the preview connection', () => {
    it('should open one for a running preview, name it, and show the preview in two frames once it is ready', async () => {
      const { app, panel } = await openRemote();
      const channel = await connect(app);

      const relay = await within(panel).findByTitle('Preview relay') as HTMLIFrameElement;
      expect(relay).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
      expect(within(panel).getByRole('status')).toHaveTextContent('Loading the preview…');
      expect(decodePreviewFrame(channel.sent[0])).toMatchObject({ type: FRAME.target });

      const relayUrl = new URL(relay.src);
      const origin = relayUrl.origin;
      const sessionId = relayUrl.searchParams.get('session');
      expect(origin).toBe(ORIGIN);
      expect(relayUrl.searchParams.get('parent')).toBe(location.origin);
      expect(sessionId).toMatch(/^[0-9a-f]{16}$/);

      act(() => window.dispatchEvent(new MessageEvent('message', { origin, source: (relay as HTMLIFrameElement).contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));

      const frame = await within(panel).findByTitle('Preview of shop · web');
      expect(frame).toHaveAttribute('src', `${origin}/?__arc_session=${sessionId}`);
      expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');

      act(() => window.dispatchEvent(new MessageEvent('message', {
        origin,
        source: (frame as HTMLIFrameElement).contentWindow,
        data: { arcPreview: 1, type: 'socket.open', id: 's1', path: '/?token=1', protocols: ['vite-hmr'] },
      })));
      expect(sentTypes(channel)).toContain(FRAME.socketOpen);
    });

    it('should wait for a connection that cannot open preview channels', async () => {
      const { app, panel } = await openRemote();
      (app.connection as { openPreviewChannel?: unknown }).openPreviewChannel = undefined;

      act(() => app.connection.emitEvent(state({ run: builtRevision(1) })));

      expect(within(panel).getByRole('status')).toHaveTextContent('Connecting to the host…');
    });

    it('should reload the frame when the build counts another revision, and rebuild on refresh', async () => {
      const { user, app, panel } = await openRemote();
      await connect(app);
      const relay = await within(panel).findByTitle('Preview relay') as HTMLIFrameElement;
      const origin = new URL(relay.src).origin;
      act(() => window.dispatchEvent(new MessageEvent('message', { origin, source: relay.contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));
      const frame = await within(panel).findByTitle('Preview of shop · web');

      await chooseFromPreviewMenu(user, panel, 'Build again');
      act(() => app.connection.emitEvent(state({ run: builtRevision(2) })));

      expect(sentOf(app, 'preview.rebuild')).toEqual([{ type: 'preview.rebuild', project: 'shop', service: 'web' }]);
      expect(await within(panel).findByTitle('Preview of shop · web')).not.toBe(frame);
    });

    it('should reload the tunnel iframe on preview.reload for the active target only', async () => {
      const { app, panel } = await openRemote();
      await connect(app);
      const relay = await within(panel).findByTitle('Preview relay') as HTMLIFrameElement;
      const origin = new URL(relay.src).origin;
      act(() => window.dispatchEvent(new MessageEvent('message', { origin, source: relay.contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));
      const initialFrame = await within(panel).findByTitle('Preview of shop · web');

      act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'blog' }));
      act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop', task: { conversationId: 'c1', taskId: 'T-3' } }));
      expect(await within(panel).findByTitle('Preview of shop · web')).toBe(initialFrame);

      act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop' }));
      expect(await within(panel).findByTitle('Preview of shop · web')).not.toBe(initialFrame);
    });

    it('should not take messages of a page that is not one of its frames', async () => {
      const { app, panel } = await openRemote();
      await connect(app);
      const relay = await within(panel).findByTitle('Preview relay') as HTMLIFrameElement;
      const origin = new URL(relay.src).origin;

      act(() => window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example.com', source: relay.contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));

      expect(within(panel).queryByTitle('Preview of shop · web')).not.toBeInTheDocument();
      expect(origin).not.toBe('https://evil.example.com');
    });

    it('should end the connection when the server stopped the preview as idle, and open it again', async () => {
      const { app } = await openRemote();
      const channel = await connect(app);
      const opens = sentOf(app, 'preview.open').length;

      act(() => app.connection.emitEvent(state({ run: { status: 'stopped', reason: 'idle' } })));

      expect(channel.closed).toBe(true);
      expect(sentOf(app, 'preview.open')).toHaveLength(opens + 1);
    });

    it('should open the connection for the folder of a task', async () => {
      const { user, app, panel } = await openRemote();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'T-3 Cart' }));
      const task = { conversationId: 'c1', taskId: 'T-3' };

      act(() => app.connection.emitEvent(state({ task, run: builtRevision(1) })));
      await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));
      act(() => channelOf(app).handlers.onOpen());

      expect(JSON.parse(new TextDecoder().decode(decodePreviewFrame(channelOf(app).sent[0])!.payload))).toEqual({ project: 'shop', task, mode: 'bundled', service: 'web' });
    });
  });

  describe('the page of the preview', () => {
    async function openFrames() {
      const opened = await openRemote();
      await connect(opened.app);
      const relay = await within(opened.panel).findByTitle('Preview relay') as HTMLIFrameElement;
      const sessionId = new URL(relay.src).searchParams.get('session')!;
      act(() => window.dispatchEvent(new MessageEvent('message', { origin: ORIGIN, source: relay.contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));
      await within(opened.panel).findByTitle('Preview of shop · web');
      return { ...opened, sessionId };
    }
    const frameOf = (panel: HTMLElement) => within(panel).getByTitle('Preview of shop · web') as HTMLIFrameElement;
    const report = (panel: HTMLElement, path: string, origin = ORIGIN) =>
      act(() => window.dispatchEvent(new MessageEvent('message', { origin, source: frameOf(panel).contentWindow, data: { arcPreview: 1, type: 'page.at', path, canGoBack: true } })));
    const address = (panel: HTMLElement) => within(panel).getByRole('textbox', { name: 'Page address' });

    it('should show the address without the session and keep the page on reload and on a new build', async () => {
      const { user, app, panel, sessionId } = await openFrames();
      report(panel, `/cart?__arc_session=${sessionId}`);
      expect(address(panel)).toHaveValue('/cart');

      await user.click(within(panel).getByRole('button', { name: 'Reload the page' }));
      expect(frameOf(panel)).toHaveAttribute('src', `${ORIGIN}/cart?__arc_session=${sessionId}`);

      report(panel, '/cart/pay');
      act(() => app.connection.emitEvent(state({ run: builtRevision(2) })));
      expect(frameOf(panel)).toHaveAttribute('src', `${ORIGIN}/cart/pay?__arc_session=${sessionId}`);

      act(() => app.connection.emitEvent({ type: 'preview.reload', project: 'shop' }));
      expect(frameOf(panel)).toHaveAttribute('src', `${ORIGIN}/cart/pay?__arc_session=${sessionId}`);
    });

    it('should ask the page to go back and ignore the report of another origin', async () => {
      const { user, panel } = await openFrames();
      report(panel, '/evil', 'https://evil.example.com');
      expect(address(panel)).toHaveValue('/');

      report(panel, '/cart');
      const post = rs.spyOn(frameOf(panel).contentWindow!, 'postMessage');
      await user.click(within(panel).getByRole('button', { name: 'Back' }));

      expect(post).toHaveBeenCalledWith({ arcPreview: 1, type: 'page.back' }, ORIGIN);
    });
  });

  describe('a connection that is not direct', () => {
    it('should show no preview and close when the selected pair is a relay', async () => {
      const { app, panel } = await openRemote();
      const channel = await connect(app, 'relay');

      expect(await within(panel).findByText(DIRECT_NOTICE)).toBeInTheDocument();
      expect(channel.closed).toBe(true);
      expect(within(panel).queryByTitle('Preview relay')).not.toBeInTheDocument();
    });

    it('should show the notice when the host refuses a relayed connection', async () => {
      const { app, panel } = await openRemote();
      const channel = await connect(app, 'unknown');
      await fromHost(channel, FRAME.error, 0, { message: 'Preview needs a direct connection', status: 403 });

      expect(await within(panel).findByText(DIRECT_NOTICE)).toBeInTheDocument();
    });

    it('should close when the channel closes', async () => {
      const { app, panel } = await openRemote();
      act(() => app.connection.emitEvent(state({ run: builtRevision(1) })));
      await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));

      act(() => channelOf(app).handlers.onClose('closed'));

      expect(await within(panel).findByRole('alert')).toHaveTextContent('The preview connection closed.');
    });

    it('should decide by the speed of the probe when the pair cannot be told', async () => {
      const { app, panel } = await openRemote();
      let now = 0;
      rs.spyOn(performance, 'now').mockImplementation(() => now);
      const channel = await connect(app, 'unknown');
      await waitFor(() => expect(sentTypes(channel)).toContain(FRAME.request));
      const probe = channel.sent.map(frame => decodePreviewFrame(frame)!).find(frame => frame.type === FRAME.request)!;
      now = PROBE_LIMIT_MS + 1;

      await fromHost(channel, FRAME.responseEnd, probe.requestId);

      expect(await within(panel).findByText(DIRECT_NOTICE)).toBeInTheDocument();
    });

    it('should show the preview when the probe is fast', async () => {
      const { app, panel } = await openRemote();
      const channel = await connect(app, 'unknown');
      await waitFor(() => expect(sentTypes(channel)).toContain(FRAME.request));
      const probe = channel.sent.map(frame => decodePreviewFrame(frame)!).find(frame => frame.type === FRAME.request)!;

      await fromHost(channel, FRAME.responseEnd, probe.requestId);

      expect(await within(panel).findByTitle('Preview relay')).toBeInTheDocument();
    });

    it('should show a failed connection when the probe cannot run', async () => {
      const { app, panel } = await openRemote();
      const channel = await connect(app, 'unknown');
      await waitFor(() => expect(sentTypes(channel)).toContain(FRAME.request));
      const probe = channel.sent.map(frame => decodePreviewFrame(frame)!).find(frame => frame.type === FRAME.request)!;

      await fromHost(channel, FRAME.error, probe.requestId, { message: 'nope', status: 502 });

      expect(await within(panel).findByRole('alert')).toHaveTextContent('The preview connection closed.');
    });
  });

  describe('a connection that fails', () => {
    it('should say when the preview channel closes', async () => {
      const { app, panel } = await openRemote();
      act(() => app.connection.emitEvent(state({ run: builtRevision(1) })));
      await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));

      act(() => channelOf(app).handlers.onClose('closed'));

      expect(await within(panel).findByRole('alert')).toHaveTextContent('The preview connection closed.');
    });

    it('should show what the host refused and try again with a new connection', async () => {
      const { user, app, panel } = await openRemote();
      const channel = await connect(app);
      await fromHost(channel, FRAME.error, 0, { message: 'The preview is not running', status: 503 });
      expect(app.connection.previewChannels).toHaveLength(1);
      // The first connection ended before it settled, so the failure replaces the frames.
      expect(await within(panel).findByRole('alert')).toHaveTextContent('The preview is not running');

      await user.click(within(panel).getByRole('button', { name: 'Try again' }));

      await waitFor(() => expect(app.connection.previewChannels).toHaveLength(2));
      expect(within(panel).getByRole('status')).toHaveTextContent('Connecting to the host…');
    });

    it('should end a connection that was ready when its channel closes', async () => {
      const { app, panel } = await openRemote();
      const channel = await connect(app);
      await within(panel).findByTitle('Preview relay');

      act(() => channel.handlers.onClose('closed'));

      expect(await within(panel).findByRole('alert')).toHaveTextContent('The preview connection closed.');
    });
  });
});
