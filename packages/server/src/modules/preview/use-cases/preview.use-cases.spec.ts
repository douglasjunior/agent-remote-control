import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { PREVIEW_CLOSING_ERROR, PREVIEW_NOT_CONFIGURED_ERROR, PREVIEW_RELEASING_ERROR } from './start-preview.use-case.js';


const DEV_COMMAND = 'pnpm dev -- --port {port}';
const TASK = { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' };
const TASK_FOLDER = `/workspaces/.worktrees/${PREVIEW_CONVERSATION}/T-1`;

describe('the preview use cases', () => {
  let kit: ReturnType<typeof createPreviewKit>;

  beforeEach(() => {
    kit = createPreviewKit();
  });

  describe('StartPreviewUseCase', () => {
    it('should start the dev command the project has, in its folder', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      const outcome = await kit.start.execute({ project: 'shop' });

      expect(outcome).toEqual({
        ok: true,
        view: {
          folder: '/workspaces/shop',
          project: 'shop',
          mode: 'dev',
          revision: 0,
          status: 'starting',
          phase: 'start',
          configured: true,
        },
      });
      expect(kit.processes.started[0].options).toMatchObject({ directory: '/workspaces/shop', command: 'pnpm dev -- --port 5200' });
    });

    it('should run setupCommand in workingDir when configured', async () => {
      await kit.projectSettings.save('shop', {
        setupCommand: 'pnpm install',
        devCommand: DEV_COMMAND,
        workingDir: 'apps/web',
      });

      const outcome = await kit.start.execute({ project: 'shop' });

      expect(outcome).toMatchObject({ ok: true, view: { phase: 'setup', configured: true } });
      expect(kit.processes.started[0].options).toEqual({ directory: '/workspaces/shop/apps/web', command: 'pnpm install', port: 0 });
    });

    it('should reuse the saved preview port for the project folder and keep it on a transient collision', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started[0].options.port).toBe(5200);
      expect((await kit.projectSettings.get('shop')).previewPort).toBe(5200);

      await kit.sessions.stop('/workspaces/shop', 'shop', 'dev', undefined, 'idle');
      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started[1].options.port).toBe(5200);

      await kit.sessions.stop('/workspaces/shop', 'shop', 'dev', undefined, 'idle');
      kit.network.takenPorts.add(5200);
      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started[2].options.port).toBe(5201);
      expect((await kit.projectSettings.get('shop')).previewPort).toBe(5200);

      await kit.sessions.stop('/workspaces/shop', 'shop', 'dev', undefined, 'idle');
      kit.network.takenPorts.delete(5200);
      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started[3].options.port).toBe(5200);
    });

    it('should keep dynamic ports for task folders without overwriting the project preview port', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND, previewPort: 5234 });

      await kit.start.execute({ project: 'shop', task: TASK });

      expect(kit.network.requestedPreferredPorts).toEqual([undefined]);
      expect(kit.processes.started[0].options.port).toBe(5200);
      expect((await kit.projectSettings.get('shop')).previewPort).toBe(5234);
    });

    it('should start in the folder of a task of the project, which the server resolves', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      const outcome = await kit.start.execute({ project: 'shop', task: TASK });

      expect(outcome).toMatchObject({ ok: true, view: { folder: TASK_FOLDER, task: TASK, status: 'starting' } });
      expect(kit.processes.started[0].options.directory).toBe(TASK_FOLDER);
    });

    it('should refuse a task that has no folder yet', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      const outcome = await kit.start.execute({ project: 'shop', task: { ...TASK, taskId: 'T-2' } });

      expect(outcome).toMatchObject({ ok: false, error: expect.stringContaining('has no folder yet') });
      expect(kit.processes.started).toHaveLength(0);
    });

    it.each([
      ['a task that is not on the board', { ...TASK, taskId: 'T-9' }],
      ['a feature', { ...TASK, taskId: 'F-1' }],
      ['a task of another project', TASK],
      ['a task of another conversation', { ...TASK, conversationId: 'other' }],
      ['a name that is not a folder name', { ...TASK, taskId: '../..' }],
    ])('should refuse %s', async (_name, task) => {
      const project = task === TASK ? 'notes' : 'shop';

      await kit.projectSettings.save(project, { devCommand: DEV_COMMAND });

      const outcome = await kit.start.execute({ project, task });

      expect(outcome).toMatchObject({ ok: false, error: expect.stringContaining('Unknown task') });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse the task whose folder name the task folders reject', async () => {
      rs.spyOn(kit.taskFolders, 'exists').mockRejectedValue(new Error('Invalid task folder name'));
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      await expect(kit.start.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('has no folder yet') });
      await expect(kit.listTasks.execute(PREVIEW_CONVERSATION)).resolves.toEqual([]);
    });

    it('should refuse a project with no dev command, whatever package manager its files suggest', async () => {
      const outcome = await kit.start.execute({ project: 'notes' });

      expect(outcome).toMatchObject({ ok: false, ...PREVIEW_NOT_CONFIGURED_ERROR });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should start nothing once the server is shutting down, which an open of a stopped preview meets too', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
      await kit.sessions.onModuleDestroy();

      await expect(kit.start.execute({ project: 'shop' })).resolves.toMatchObject({ ok: false, ...PREVIEW_CLOSING_ERROR });
      await expect(kit.open.execute({ project: 'shop' })).resolves.toMatchObject({ ok: false, ...PREVIEW_CLOSING_ERROR });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse start, retry, rebuild and open while the task folder is being released', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND, buildCommand: 'pnpm build' });

      await kit.sessions.duringRelease(TASK_FOLDER, async () => {
        await expect(kit.open.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        await expect(kit.start.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        await expect(kit.start.execute({ project: 'shop', task: TASK, mode: 'bundled', rebuild: true })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        return { released: false };
      });

      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse an unknown project', async () => {
      await expect(kit.start.execute({ project: 'missing' })).resolves.toMatchObject({ ok: false, error: 'Unknown project "missing"' });
    });

    it('should build a bundled preview with the commands the project has', async () => {
      await kit.projectSettings.save('shop', { buildCommand: 'pnpm build', outputDir: 'out' });

      const outcome = await kit.start.execute({ project: 'shop', mode: 'bundled' });

      expect(outcome).toMatchObject({ ok: true, view: { mode: 'bundled', status: 'starting', configured: true } });
      expect(kit.processes.started[0].options).toMatchObject({ directory: '/workspaces/shop', command: 'pnpm build' });
    });

    it('should serve the dist folder when the project records no output folder', async () => {
      kit.bundles.entries.add('/workspaces/notes/dist');
      await kit.projectSettings.save('notes', { buildCommand: 'npm run build' });

      await kit.start.execute({ project: 'notes', mode: 'bundled' });
      kit.processes.started[0].exit(0);

      await rs.waitFor(() => expect(kit.sessions.bundleDirectory('/workspaces/notes')).toBe('/workspaces/notes/dist'));
    });

    it('should refuse a bundled preview with no build command', async () => {
      await expect(kit.start.execute({ project: 'notes', mode: 'bundled' })).resolves.toMatchObject({ ok: false, ...PREVIEW_NOT_CONFIGURED_ERROR });
    });

    it('should build a running bundled preview again on a rebuild without re-running setup, and run setup when not running', async () => {
      kit.bundles.entries.add('/workspaces/shop/dist');
      await kit.projectSettings.save('shop', { setupCommand: 'pnpm install', buildCommand: 'pnpm build' });
      await kit.start.execute({ project: 'shop', mode: 'bundled', rebuild: true });
      expect(kit.processes.started[0].options.command).toBe('pnpm install');
      kit.processes.started[0].exit(0);
      await rs.waitFor(() => expect(kit.processes.started).toHaveLength(2));
      kit.processes.started[1].exit(0);
      await rs.waitFor(() => expect(kit.sessions.state('/workspaces/shop', 'shop', 'bundled').status).toBe('running'));

      await kit.start.execute({ project: 'shop', mode: 'bundled', rebuild: true });

      expect(kit.processes.started).toHaveLength(3);
      expect(kit.processes.started[2].options.command).toBe('pnpm build');
    });
  });

  describe('OpenPreviewUseCase', () => {
    it('should describe a project that has no command as stopped and not configured, without starting anything', async () => {
      await expect(kit.open.execute({ project: 'shop' })).resolves.toEqual({
        ok: true,
        view: { folder: '/workspaces/shop', project: 'shop', mode: 'dev', revision: 0, status: 'stopped', reason: 'not-started', configured: false },
      });
      await expect(kit.open.execute({ project: 'shop', mode: 'bundled' })).resolves.toMatchObject({ ok: true, view: { configured: false } });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should start the preview of a configured project that is stopped, and only once', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      await expect(kit.open.execute({ project: 'shop' })).resolves.toMatchObject({ ok: true, view: { status: 'starting', configured: true } });
      await expect(kit.open.execute({ project: 'shop' })).resolves.toMatchObject({ ok: true, view: { status: 'starting' } });

      expect(kit.processes.started).toHaveLength(1);
    });

    it('should open it again after the server stopped it, which a restart does too', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
      await kit.open.execute({ project: 'shop' });
      await kit.sessions.stop('/workspaces/shop', 'shop', 'dev', undefined, 'idle');

      await expect(kit.open.execute({ project: 'shop' })).resolves.toMatchObject({ ok: true, view: { status: 'starting' } });

      expect(kit.processes.started).toHaveLength(2);
    });

    it('should leave a failed preview failed until it is started again', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
      await kit.open.execute({ project: 'shop' });
      kit.processes.started[0].exit(1);

      await expect(kit.open.execute({ project: 'shop' })).resolves.toMatchObject({ ok: true, view: { status: 'failed', phase: 'start', configured: true } });
      expect(kit.processes.started).toHaveLength(1);

      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started).toHaveLength(2);
    });

    it('should open the preview of a task apart from the one of its project', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      await expect(kit.open.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: true, view: { task: TASK, status: 'starting' } });

      expect(kit.sessions.state('/workspaces/shop', 'shop').status).toBe('stopped');
    });

    it('should open a bundled preview by its mode', async () => {
      await kit.projectSettings.save('notes', { buildCommand: 'pnpm build' });

      await expect(kit.open.execute({ project: 'notes', mode: 'bundled' })).resolves.toMatchObject({ ok: true, view: { mode: 'bundled', status: 'starting', configured: true } });
      await expect(kit.open.execute({ project: 'notes' })).resolves.toMatchObject({ ok: true, view: { mode: 'dev', status: 'stopped', configured: false } });
    });

    it('should count as someone looking, which keeps a running preview from stopping as idle', async () => {
      const touch = rs.spyOn(kit.sessions, 'touch');
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
      await kit.open.execute({ project: 'shop' });

      await kit.open.execute({ project: 'shop' });

      expect(touch).toHaveBeenCalledWith('/workspaces/shop', 'dev');
    });

    it('should refuse start, retry, rebuild and open while the task folder is being released', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND, buildCommand: 'pnpm build' });

      await kit.sessions.duringRelease(TASK_FOLDER, async () => {
        await expect(kit.open.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        await expect(kit.start.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        await expect(kit.start.execute({ project: 'shop', task: TASK, mode: 'bundled', rebuild: true })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        return { released: false };
      });

      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse an unknown project', async () => {
      await expect(kit.open.execute({ project: 'missing' })).resolves.toMatchObject({ ok: false, error: 'Unknown project "missing"' });
    });
  });

  describe('ListPreviewTasksUseCase', () => {
    it('should list the tasks of the conversation whose folder exists', async () => {
      await expect(kit.listTasks.execute(PREVIEW_CONVERSATION)).resolves.toEqual(['T-1']);
    });
  });
});
