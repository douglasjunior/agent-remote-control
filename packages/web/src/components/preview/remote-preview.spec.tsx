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
import { openConversation, type AppHarness } from '../../test/render-app.js';

import { DIRECT_NOTICE } from './remote-frame.js';
import { HOST_FAILED_NOTICE, NOT_SET_UP_NOTICE } from './remote-preview.js';
import { PROBE_LIMIT_MS } from './use-remote-preview.js';


type PreviewState = Extract<ServerEvent, { type: 'preview.state' }>;

const HOST = 'preview.example.com';
const BUILD = 'pnpm build';

function state(change: Partial<PreviewState> = {}): ServerEvent {
  return {
    type: 'preview.state',
    project: 'shop',
    mode: 'bundled',
    status: 'stopped',
    revision: 0,
    setupCommand: null,
    devCommand: 'pnpm dev --port {port}',
    buildCommand: BUILD,
    outputDir: 'dist',
    workingDir: null,
    recordedBy: null,
    ...change,
  };
}

const buffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
const fromHost = (channel: FakePreviewChannel, type: PreviewFrameType, requestId = 0, payload?: Uint8Array | object) =>
  act(() => channel.handlers.onFrame(buffer(encodePreviewFrame(type, requestId, payload))));

function stubConfig(config: unknown, ok = true) {
  rs.stubGlobal('fetch', rs.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => config })));
}

async function openRemote(config: unknown = { host: HOST }) {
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
  act(() => app.connection.emitEvent(state({ status: 'running', revision: 1 })));
  await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));
  const channel = channelOf(app);
  act(() => channel.handlers.onOpen());
  await fromHost(channel, FRAME.ready);
  act(() => channel.handlers.onPath(path));
  return channel;
}

describe('RemotePreview', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  describe('before a preview can show', () => {
    it('should say when the server shows no previews', async () => {
      const { panel } = await openRemote({ host: null });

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

    it('should ask for the bundled preview and offer the build with the commands the project has', async () => {
      const { user, app, panel } = await openRemote();
      await waitFor(() => expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'shop', mode: 'bundled' }));

      act(() => app.connection.emitEvent(state()));
      expect(within(panel).getByLabelText('Build command')).toHaveValue(BUILD);
      expect(within(panel).getByLabelText('Output folder')).toHaveValue('dist');
      await user.click(within(panel).getByRole('button', { name: 'Build and start preview' }));

      expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', mode: 'bundled' }]);
    });

    it('should send the build command, setup command (or null to clear) and output folder the user changed, and show workingDir', async () => {
      const { user, app, panel } = await openRemote();
      act(() => app.connection.emitEvent(state({ setupCommand: 'pnpm install', buildCommand: null, outputDir: null, workingDir: 'apps/web', recordedBy: 'Developer Agent' })));
      const start = within(panel).getByRole('button', { name: 'Build and start preview' });

      expect(within(panel).getByText('Last changed by Developer Agent')).toBeInTheDocument();
      expect(within(panel).getByText(/Runs in apps\/web/)).toBeInTheDocument();

      await user.clear(within(panel).getByLabelText('Setup command (optional)'));
      await user.type(within(panel).getByLabelText('Build command'), 'npm run build');
      await user.clear(within(panel).getByLabelText('Output folder'));
      await user.type(within(panel).getByLabelText('Output folder'), 'out');
      await user.click(start);

      expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', mode: 'bundled', setupCommand: null, buildCommand: 'npm run build', outputDir: 'out' }]);
    });

    it('should not start a build without a command or a folder', async () => {
      const { user, app, panel } = await openRemote();
      act(() => app.connection.emitEvent(state({ buildCommand: null })));
      const start = within(panel).getByRole('button', { name: 'Build and start preview' });

      expect(start).toBeDisabled();
      await user.type(within(panel).getByLabelText('Build command'), 'x');
      await user.clear(within(panel).getByLabelText('Output folder'));
      expect(start).toBeDisabled();
    });

    it('should show the build that failed and the refusal of the server', async () => {
      const { app, panel } = await openRemote();

      act(() => app.connection.emitEvent(state({ status: 'failed', error: 'The build stopped with exit code 2', logs: ['error TS2322'] })));
      act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', mode: 'bundled', reason: 'no build command' }));

      expect(within(panel).getAllByRole('alert')[0]).toHaveTextContent('The build stopped with exit code 2');
      expect(within(panel).getByLabelText('Last lines of the build')).toHaveTextContent('error TS2322');
      expect(within(panel).getAllByRole('alert')[1]).toHaveTextContent('no build command');
    });

    it('should say the project is building or installing dependencies', async () => {
      const { app, panel } = await openRemote();

      act(() => app.connection.emitEvent(state({ status: 'starting', phase: 'setup' })));
      expect(within(panel).getByRole('status')).toHaveTextContent('Installing dependencies…');

      act(() => app.connection.emitEvent(state({ status: 'starting', phase: 'build' })));
      expect(within(panel).getByRole('status')).toHaveTextContent('Building the project…');
    });

    it('should say there is no project yet', async () => {
      stubConfig({ host: HOST });
      const user = userEvent.setup();
      const app = openConversation();
      act(() => app.connection.emitTransport('webrtc'));
      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(await screen.findByText(/There is no project yet/)).toBeInTheDocument();
    });

    it('should switch to the dev server with live reload', async () => {
      const { user, app, panel } = await openRemote();

      await user.click(within(panel).getByRole('switch', { name: 'Live reload' }));
      await waitFor(() => expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'shop', mode: 'dev' }));
      act(() => app.connection.emitEvent(state({ mode: 'dev' })));
      await user.click(within(panel).getByRole('button', { name: 'Start preview' }));
      act(() => app.connection.emitEvent(state({ mode: 'dev', status: 'starting' })));

      expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', mode: 'dev' }]);
      expect(within(panel).getByRole('status')).toHaveTextContent('Starting the dev server…');
    });
  });

  describe('the preview connection', () => {
    it('should open one for a running preview, name it, and show the preview in two frames once it is ready', async () => {
      const { app, panel } = await openRemote();
      const channel = await connect(app);

      const relay = await within(panel).findByTitle('Preview relay');
      expect(relay).toHaveAttribute('src', expect.stringMatching(new RegExp(`^http://[0-9a-f]{16}\\.${HOST}/__arc/relay\\.html$`)));
      expect(relay).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
      expect(within(panel).getByRole('status')).toHaveTextContent('Loading the preview…');
      expect(decodePreviewFrame(channel.sent[0])).toMatchObject({ type: FRAME.target });

      const origin = new URL(relay.getAttribute('src')!).origin;
      act(() => window.dispatchEvent(new MessageEvent('message', { origin, source: (relay as HTMLIFrameElement).contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));

      const frame = await within(panel).findByTitle('Preview of shop');
      expect(frame).toHaveAttribute('src', `${origin}/`);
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

      act(() => app.connection.emitEvent(state({ status: 'running', revision: 1 })));

      expect(within(panel).getByRole('status')).toHaveTextContent('Connecting to the host…');
    });

    it('should reload the frame when the build counts another revision, and rebuild on refresh', async () => {
      const { user, app, panel } = await openRemote();
      await connect(app);
      const relay = await within(panel).findByTitle('Preview relay') as HTMLIFrameElement;
      const origin = new URL(relay.src).origin;
      act(() => window.dispatchEvent(new MessageEvent('message', { origin, source: relay.contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));
      const frame = await within(panel).findByTitle('Preview of shop');

      await user.click(within(panel).getByRole('button', { name: 'Refresh preview' }));
      act(() => app.connection.emitEvent(state({ status: 'running', revision: 2 })));

      expect(sentOf(app, 'preview.rebuild')).toEqual([{ type: 'preview.rebuild', project: 'shop' }]);
      expect(await within(panel).findByTitle('Preview of shop')).not.toBe(frame);
    });

    it('should not take messages of a page that is not one of its frames', async () => {
      const { app, panel } = await openRemote();
      await connect(app);
      const relay = await within(panel).findByTitle('Preview relay') as HTMLIFrameElement;
      const origin = new URL(relay.src).origin;

      act(() => window.dispatchEvent(new MessageEvent('message', { origin: 'https://evil.example.com', source: relay.contentWindow, data: { arcPreview: 1, type: 'relay.ready' } })));

      expect(within(panel).queryByTitle('Preview of shop')).not.toBeInTheDocument();
      expect(origin).not.toBe('https://evil.example.com');
    });

    it('should stop the preview from its button, ending the connection', async () => {
      const { user, app, panel } = await openRemote();
      const channel = await connect(app);

      await user.click(within(panel).getByRole('button', { name: 'Stop preview' }));
      act(() => app.connection.emitEvent(state({ status: 'stopped' })));

      expect(sentOf(app, 'preview.stop')).toEqual([{ type: 'preview.stop', project: 'shop', mode: 'bundled' }]);
      expect(channel.closed).toBe(true);
    });

    it('should open the connection for the folder of a task', async () => {
      const { user, app, panel } = await openRemote();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'shop · T-3 Cart' }));
      const task = { conversationId: 'c1', taskId: 'T-3' };

      act(() => app.connection.emitEvent(state({ task, status: 'running', revision: 1 })));
      await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));
      act(() => channelOf(app).handlers.onOpen());

      expect(JSON.parse(new TextDecoder().decode(decodePreviewFrame(channelOf(app).sent[0])!.payload))).toEqual({ project: 'shop', task, mode: 'bundled' });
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

    it('should show the notice when no direct path can be made', async () => {
      const { app, panel } = await openRemote();
      act(() => app.connection.emitEvent(state({ status: 'running', revision: 1 })));
      await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));

      act(() => channelOf(app).handlers.onClose('direct'));

      expect(await within(panel).findByText(DIRECT_NOTICE)).toBeInTheDocument();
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
    it.each([
      ['unauthorized', 'The host did not accept the access token.'],
      ['incompatible', 'The host speaks another protocol version.'],
      ['untrusted', 'The host did not present the certificate of its link.'],
      ['closed', 'The preview connection closed.'],
    ] as const)('should say why it closed: %s', async (reason, message) => {
      const { app, panel } = await openRemote();
      act(() => app.connection.emitEvent(state({ status: 'running', revision: 1 })));
      await waitFor(() => expect(app.connection.previewChannels).toHaveLength(1));

      act(() => channelOf(app).handlers.onClose(reason));

      expect(await within(panel).findByRole('alert')).toHaveTextContent(message);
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
