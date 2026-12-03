import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { openConversation, type AppHarness } from '../../test/render-app.js';

import { REMOTE_NOTICE } from './preview-panel.js';
import { PREVIEW_POLL_MS } from './use-preview.js';


const DEV_COMMAND = 'pnpm dev -- --host 127.0.0.1 --port {port} --strictPort';
const URL = 'http://127.0.0.1:5200';

type PreviewState = Extract<ServerEvent, { type: 'preview.state' }>;

function state(change: Partial<PreviewState> = {}): ServerEvent {
  return { type: 'preview.state', project: 'shop', status: 'stopped', devCommand: DEV_COMMAND, ...change };
}

async function openPanel(projects: string[] = ['shop', 'blog']) {
  const user = userEvent.setup();
  const app = openConversation();
  act(() => app.connection.emitEvent({ type: 'projects.list', projects }));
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

  it('should open from the conversation header, remember it and close again', async () => {
    const { user, panel } = await openPanel();
    expect(panel).toBeInTheDocument();
    expect(localStorage.getItem('arc.previewPanelOpen')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Hide preview' }));

    expect(screen.queryByRole('complementary', { name: 'Preview' })).not.toBeInTheDocument();
  });

  it('should ask about the first project and offer to start it with its dev command', async () => {
    const { user, app, panel } = await openPanel();
    expect(sentOf(app, 'preview.get')).toEqual([{ type: 'preview.get', project: 'shop' }]);

    act(() => app.connection.emitEvent(state()));
    const command = within(panel).getByLabelText('Dev command');
    expect(command).toHaveValue(DEV_COMMAND);
    await user.click(within(panel).getByRole('button', { name: 'Start preview' }));

    expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop' }]);
  });

  it('should need a dev command for a project that has none, and send it with the start', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ devCommand: null })));
    const start = within(panel).getByRole('button', { name: 'Start preview' });
    expect(start).toBeDisabled();

    await user.type(within(panel).getByLabelText('Dev command'), '  npm run dev -- --port {{port} ');
    await user.click(start);

    expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', command: 'npm run dev -- --port {port}' }]);
  });

  it('should send a command the user changed and keep the one the project has otherwise', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state()));

    await user.type(within(panel).getByLabelText('Dev command'), ' --open');
    await user.click(within(panel).getByRole('button', { name: 'Start preview' }));

    expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', command: `${DEV_COMMAND} --open` }]);
  });

  it('should show the dev server starting, with a way to stop it', async () => {
    const { user, app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ status: 'starting' })));
    expect(within(panel).getByRole('status')).toHaveTextContent('Starting the dev server…');
    await user.click(within(panel).getByRole('button', { name: 'Stop preview' }));

    expect(sentOf(app, 'preview.stop')).toEqual([{ type: 'preview.stop', project: 'shop' }]);
  });

  it('should show the running dev server in a sandboxed frame, reload it and open it in a new tab', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'running', url: URL })));

    const frame = within(panel).getByTitle('Preview of shop');
    expect(frame).toHaveAttribute('src', URL);
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    const link = within(panel).getByRole('link', { name: 'Open preview in a new tab' });
    expect(link).toHaveAttribute('href', URL);
    expect(link).toHaveAttribute('target', '_blank');

    await user.click(within(panel).getByRole('button', { name: 'Reload preview' }));

    expect(within(panel).getByTitle('Preview of shop')).not.toBe(frame);
    await user.click(within(panel).getByRole('button', { name: 'Stop preview' }));
    expect(sentOf(app, 'preview.stop')).toHaveLength(1);
  });

  it('should show why it failed with the last lines of the dev server, and let the user try again', async () => {
    const { user, app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ status: 'failed', error: 'The dev server stopped with exit code 1', logs: ['error: port in use'] })));

    expect(within(panel).getByRole('alert')).toHaveTextContent('The dev server stopped with exit code 1');
    expect(within(panel).getByLabelText('Last lines of the dev server')).toHaveTextContent('error: port in use');
    await user.click(within(panel).getByRole('button', { name: 'Start preview' }));
    expect(sentOf(app, 'preview.start')).toHaveLength(1);
  });

  it('should show a failure that left no output', async () => {
    const { app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ status: 'failed', error: 'The preview could not start: no port', logs: [] })));

    expect(within(panel).getByRole('alert')).toHaveTextContent('could not start');
    expect(within(panel).queryByLabelText('Last lines of the dev server')).not.toBeInTheDocument();
  });

  it('should show why the server refused a start, until a new state arrives', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ devCommand: null })));

    act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'shop', reason: 'This project has no dev command yet.' }));
    expect(within(panel).getByRole('alert')).toHaveTextContent('This project has no dev command yet.');

    act(() => app.connection.emitEvent(state({ devCommand: null })));
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('should ignore the refusal and the state of another project', async () => {
    const { app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state()));

    act(() => app.connection.emitEvent({ type: 'preview.refused', project: 'blog', reason: 'nope' }));
    act(() => app.connection.emitEvent(state({ project: 'blog', status: 'running', url: 'http://127.0.0.1:5300' })));

    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(panel).queryByTitle('Preview of shop')).not.toBeInTheDocument();
  });

  it('should switch project, remember the choice and ask about the new one', async () => {
    const { user, app, panel } = await openPanel();

    await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
    await user.click(await screen.findByRole('option', { name: 'blog' }));

    expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'blog' });
    expect(localStorage.getItem('arc.previewProject')).toBe('blog');
  });

  it('should start on the project remembered from the last visit', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    localStorage.setItem('arc.previewProject', 'blog');
    act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] }));
    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'blog' });
  });

  it('should work when the browser blocks storage', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] }));
    const blocked = () => {
      throw new Error('blocked');
    };
    rs.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    rs.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);

    await user.click(await screen.findByRole('button', { name: 'Show preview' }));
    const panel = await screen.findByRole('complementary', { name: 'Preview' });
    await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
    await user.click(await screen.findByRole('option', { name: 'blog' }));

    expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'blog' });
    rs.restoreAllMocks();
  });

  it('should ask again every minute while the panel is open, and stop asking once it is closed', async () => {
    rs.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { user, app } = await openPanel();
    const before = sentOf(app, 'preview.get').length;

    act(() => rs.advanceTimersByTime(PREVIEW_POLL_MS));
    expect(sentOf(app, 'preview.get')).toHaveLength(before + 1);

    await user.click(screen.getByRole('button', { name: 'Hide preview' }));
    act(() => rs.advanceTimersByTime(PREVIEW_POLL_MS * 3));
    expect(sentOf(app, 'preview.get')).toHaveLength(before + 1);
  });

  it('should say there is no project to preview yet', async () => {
    const { app, panel } = await openPanel([]);

    expect(within(panel).getByText(/There is no project yet/)).toBeInTheDocument();
    expect(sentOf(app, 'preview.get')).toHaveLength(0);
  });

  it('should only say the preview is on this computer when the connection is remote', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop'] }));
    act(() => app.connection.emitTransport('webrtc'));

    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(await screen.findByText(REMOTE_NOTICE)).toBeInTheDocument();
    expect(sentOf(app, 'preview.get')).toHaveLength(0);
    expect(screen.queryByTitle('Preview of shop')).not.toBeInTheDocument();
  });

  it('should say the same when the page was opened from another address', async () => {
    const original = window.location;
    rs.stubGlobal('location', { ...original, hostname: 'arc.example.com' });
    try {
      const user = userEvent.setup();
      const app = openConversation();

      await user.click(await screen.findByRole('button', { name: 'Show preview' }));

      expect(await screen.findByText(REMOTE_NOTICE)).toBeInTheDocument();
      expect(sentOf(app, 'preview.get')).toHaveLength(0);
    } finally {
      rs.stubGlobal('location', original);
    }
  });

  it('should ask again when the connection comes back', async () => {
    const { app } = await openPanel();
    const before = sentOf(app, 'preview.get').length;

    act(() => app.connection.emitStatus('closed'));
    act(() => app.connection.emitStatus('open'));

    expect(sentOf(app, 'preview.get')).toHaveLength(before + 1);
  });
});
