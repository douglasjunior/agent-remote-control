import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { summary } from '../../test/artifact-fixtures.js';
import { openConversation, type AppHarness } from '../../test/render-app.js';

import { MIXED_CONTENT_NOTICE } from './proxy-preview.js';
import { DIRECT_NOTICE } from './tunnel-frame.js';
import { PREVIEW_POLL_MS } from './use-preview.js';


const DEV_COMMAND = 'pnpm dev -- --host 127.0.0.1 --port {port} --strictPort';
const PROXY_PORT = 5201;

type PreviewState = Extract<ServerEvent, { type: 'preview.state' }>;

function state(change: Partial<PreviewState> = {}): ServerEvent {
  return {
    type: 'preview.state',
    project: 'shop',
    mode: 'dev',
    status: 'stopped',
    revision: 0,
    setupCommand: null,
    devCommand: DEV_COMMAND,
    buildCommand: null,
    outputDir: null,
    workingDir: null,
    recordedBy: null,
    ...change,
  };
}

async function openPanel(projects: string[] = ['shop', 'blog'], withBoard = projects.length > 0) {
  const user = userEvent.setup();
  const app = openConversation();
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

  it('should open from the conversation header, remember it and close again', async () => {
    const { user, panel } = await openPanel();
    expect(panel).toBeInTheDocument();
    expect(localStorage.getItem('arc.previewPanelOpen')).toBe('true');

    await user.click(screen.getByRole('button', { name: 'Hide preview' }));

    expect(screen.queryByRole('complementary', { name: 'Preview' })).not.toBeInTheDocument();
  });

  it('should ask about the first project and offer to start it with its dev command', async () => {
    const { user, app, panel } = await openPanel();
    expect(sentOf(app, 'preview.get')).toEqual([{ type: 'preview.get', project: 'shop', mode: 'dev' }]);

    act(() => app.connection.emitEvent(state()));
    const command = within(panel).getByLabelText('Dev command');
    expect(command).toHaveValue(DEV_COMMAND);
    await user.click(within(panel).getByRole('button', { name: 'Start preview' }));

    expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', mode: 'dev' }]);
  });

  it('should need a dev command for a project that has none, and send it with the start', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ devCommand: null })));
    const start = within(panel).getByRole('button', { name: 'Start preview' });
    expect(start).toBeDisabled();

    await user.type(within(panel).getByLabelText('Dev command'), '  npm run dev -- --port {{port} ');
    await user.click(start);

    expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', mode: 'dev', command: 'npm run dev -- --port {port}' }]);
  });

  it('should send a command the user changed and keep the one the project has otherwise', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state()));

    await user.type(within(panel).getByLabelText('Dev command'), ' --open');
    await user.click(within(panel).getByRole('button', { name: 'Start preview' }));

    expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', mode: 'dev', command: `${DEV_COMMAND} --open` }]);
  });

  it('should show the dev server starting, or installing dependencies during setup, with a way to stop it', async () => {
    const { user, app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ status: 'starting', phase: 'setup' })));
    expect(within(panel).getByRole('status')).toHaveTextContent('Installing dependencies…');

    act(() => app.connection.emitEvent(state({ status: 'starting', phase: 'start' })));
    expect(within(panel).getByRole('status')).toHaveTextContent('Starting the dev server…');
    await user.click(within(panel).getByRole('button', { name: 'Stop preview' }));

    expect(sentOf(app, 'preview.stop')).toEqual([{ type: 'preview.stop', project: 'shop', mode: 'dev' }]);
  });

  it('should show who last changed the commands, the working directory and send a changed or cleared setup command', async () => {
    const { user, app, panel } = await openPanel();

    act(() => app.connection.emitEvent(state({ setupCommand: 'pnpm install', workingDir: 'apps/web', recordedBy: 'template' })));
    expect(within(panel).getByText('Last changed by the project template')).toBeInTheDocument();
    expect(within(panel).getByText(/Runs in apps\/web/)).toBeInTheDocument();
    expect(within(panel).getByLabelText('Setup command (optional)')).toHaveValue('pnpm install');

    await user.clear(within(panel).getByLabelText('Setup command (optional)'));
    await user.click(within(panel).getByRole('button', { name: 'Start preview' }));
    expect(sentOf(app, 'preview.start')).toEqual([{ type: 'preview.start', project: 'shop', mode: 'dev', setupCommand: null }]);

    act(() => app.connection.emitEvent(state({ recordedBy: 'user' })));
    expect(within(panel).getByText('Last changed by you')).toBeInTheDocument();

    act(() => app.connection.emitEvent(state({ recordedBy: 'Git Ops Agent' })));
    expect(within(panel).getByText('Last changed by Git Ops Agent')).toBeInTheDocument();

    await user.type(within(panel).getByLabelText('Setup command (optional)'), 'npm ci');
    await user.click(within(panel).getByRole('button', { name: 'Start preview' }));

    expect(sentOf(app, 'preview.start').at(-1)).toEqual({ type: 'preview.start', project: 'shop', mode: 'dev', setupCommand: 'npm ci' });
  });

  it('should show the running dev server in a sandboxed frame via a proxy ticket, reload it and open it in a new tab', async () => {
    const { user, app, panel } = await openPanel();
    act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));

    expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', project: 'shop', host: location.hostname }]);
    expect(within(panel).getByRole('status')).toHaveTextContent('Loading preview…');

    act(() => app.connection.emitEvent({ type: 'preview.ticket', project: 'shop', port: PROXY_PORT, ticket: 't1' }));

    const frame = within(panel).getByTitle('Preview of shop');
    expect(frame).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t1`);
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    const link = within(panel).getByRole('link', { name: 'Open preview in a new tab' });
    expect(link).toHaveAttribute('href', `http://${location.hostname}:${PROXY_PORT}/`);
    expect(link).toHaveAttribute('target', '_blank');

    await user.click(within(panel).getByRole('button', { name: 'Reload preview' }));
    expect(sentOf(app, 'preview.ticket')).toHaveLength(2);
    act(() => app.connection.emitEvent({ type: 'preview.ticket', project: 'shop', port: PROXY_PORT, ticket: 't2' }));
    expect(within(panel).getByTitle('Preview of shop')).toHaveAttribute('src', `http://${location.hostname}:${PROXY_PORT}/?__arc_ticket=t2`);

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
    act(() => app.connection.emitEvent(state({ project: 'blog', status: 'running', proxyPort: 5301 })));

    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
    expect(within(panel).queryByTitle('Preview of shop')).not.toBeInTheDocument();
  });

  it('should switch project, remember the choice per conversation and ask about the new one', async () => {
    const { user, app, panel } = await openPanel();

    await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
    await user.click(await screen.findByRole('option', { name: 'blog' }));

    expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'blog', mode: 'dev' });
    expect(localStorage.getItem('arc.previewTarget.c1')).toBe('blog');
    expect(localStorage.getItem('arc.previewTarget')).toBeNull();
  });

  it('should start on the project remembered for this conversation', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    localStorage.setItem('arc.previewTarget.c1', 'blog');
    act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] }));
    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'blog', mode: 'dev' });
  });

  it('should default to the single project of a feature when the board has no tasks yet', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => {
      app.connection.emitEvent({ type: 'projects.list', projects: ['shop', 'blog'] });
      app.connection.emitEvent({ type: 'artifacts.list', conversationId: 'c1', artifacts: [summary({ id: 'F-1', type: 'feature', projectName: null, projectNames: ['blog'] })] });
    });
    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'blog', mode: 'dev' });
  });

  it('should show No app yet instead of picking the first workspace project when the conversation has no project', async () => {
    const { app, panel } = await openPanel(['shop', 'blog'], false);

    expect(within(panel).getByText('No app yet')).toBeInTheDocument();
    expect(sentOf(app, 'preview.get')).toHaveLength(0);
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
    expect(sentOf(app, 'preview.get')).toContainEqual({
      type: 'preview.get',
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

    expect(sentOf(app, 'preview.get')).toContainEqual({
      type: 'preview.get',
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

    expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'blog', mode: 'dev' });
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

    expect(within(panel).getByText('No app yet')).toBeInTheDocument();
    expect(sentOf(app, 'preview.get')).toHaveLength(0);
  });

  it('should say no preview needs a direct connection when a relay carries the connection, and ask nothing', async () => {
    const user = userEvent.setup();
    const app = openConversation();
    act(() => app.connection.emitEvent({ type: 'projects.list', projects: ['shop'] }));
    act(() => app.connection.emitTransport('turn'));

    await user.click(await screen.findByRole('button', { name: 'Show preview' }));

    expect(await screen.findByText(DIRECT_NOTICE)).toBeInTheDocument();
    expect(app.connection.previewChannels).toHaveLength(0);
    expect(sentOf(app, 'preview.get')).toHaveLength(0);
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
      act(() => app.connection.emitEvent({ type: 'preview.ticket', project: 'shop', port: PROXY_PORT, ticket: 'v6' }));

      expect(sentOf(app, 'preview.ticket')).toEqual([{ type: 'preview.ticket', project: 'shop', host: '[::1]' }]);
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
      expect(sentOf(app, 'preview.get')).toHaveLength(0);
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

      expect(await screen.findByRole('option', { name: 'shop · T-3 Cart' })).toBeInTheDocument();
      expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['shop', 'blog', 'shop · T-3 Cart']);
    });

    it('should preview the folder of a task, with its own state', async () => {
      const { user, app, panel } = await openWithTasks();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      act(() => app.connection.emitEvent(state({ status: 'running', proxyPort: PROXY_PORT })));

      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'shop · T-3 Cart' }));

      expect(sentOf(app, 'preview.get')).toContainEqual({ type: 'preview.get', project: 'shop', task: TASK, mode: 'dev' });
      expect(within(panel).queryByTitle(/Preview of/)).not.toBeInTheDocument();
      act(() => app.connection.emitEvent(state({ task: TASK, status: 'running', proxyPort: 5301 })));
      act(() => app.connection.emitEvent({ type: 'preview.ticket', project: 'shop', task: TASK, port: 5301, ticket: 'task-t1' }));
      expect(within(panel).getByTitle('Preview of shop · T-3 Cart')).toHaveAttribute('src', `http://${location.hostname}:5301/?__arc_ticket=task-t1`);
      expect(localStorage.getItem('arc.previewTarget.c1')).toBe('shop#T-3');
      await user.click(within(panel).getByRole('button', { name: 'Stop preview' }));
      expect(sentOf(app, 'preview.stop')).toEqual([{ type: 'preview.stop', project: 'shop', task: TASK, mode: 'dev' }]);
    });

    it('should show the refusal of a task preview only on that task', async () => {
      const { user, app, panel } = await openWithTasks();
      act(() => app.connection.emitEvent({ type: 'preview.targets', conversationId: 'c1', taskIds: ['T-3'] }));
      await user.click(within(panel).getByRole('combobox', { name: 'Preview project' }));
      await user.click(await screen.findByRole('option', { name: 'shop · T-3 Cart' }));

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
    const before = sentOf(app, 'preview.get').length;

    act(() => app.connection.emitStatus('closed'));
    act(() => app.connection.emitStatus('open'));

    expect(sentOf(app, 'preview.get')).toHaveLength(before + 1);
  });
});
