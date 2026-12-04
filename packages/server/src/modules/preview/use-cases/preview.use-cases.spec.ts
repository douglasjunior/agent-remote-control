import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';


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
          setupCommand: null,
          devCommand: DEV_COMMAND,
          buildCommand: null,
          outputDir: null,
          workingDir: null,
          recordedBy: null,
        },
      });
      expect(kit.processes.started[0].options).toMatchObject({ directory: '/workspaces/shop', command: 'pnpm dev -- --port 5200' });
    });

    it('should keep a dev command the user gives and run it', async () => {
      const outcome = await kit.start.execute({ project: 'notes', command: 'npm run dev -- --port {port}' });

      expect(outcome).toMatchObject({ ok: true, view: { devCommand: 'npm run dev -- --port {port}', recordedBy: 'user' } });
      expect(await kit.projectSettings.get('notes')).toEqual({
        setupCommand: null,
        devCommand: 'npm run dev -- --port {port}',
        buildCommand: null,
        outputDir: null,
        workingDir: null,
        recordedBy: 'user',
        previewPort: 5200,
      });
      expect(kit.processes.started[0].options.command).toBe('npm run dev -- --port 5200');
    });

    it('should run setupCommand in workingDir when configured', async () => {
      await kit.projectSettings.save('shop', {
        setupCommand: 'pnpm install',
        devCommand: DEV_COMMAND,
        workingDir: 'apps/web',
        recordedBy: 'Git Ops Agent',
      });

      const outcome = await kit.start.execute({ project: 'shop' });

      expect(outcome).toMatchObject({ ok: true, view: { phase: 'setup', setupCommand: 'pnpm install', workingDir: 'apps/web', recordedBy: 'Git Ops Agent' } });
      expect(kit.processes.started[0].options).toEqual({ directory: '/workspaces/shop/apps/web', command: 'pnpm install', port: 0 });
    });

    it('should normalize workingDir "." to null when saving from user start', async () => {
      await kit.start.execute({ project: 'notes', setupCommand: 'npm ci', command: DEV_COMMAND, workingDir: '.' });

      expect(await kit.projectSettings.get('notes')).toMatchObject({ setupCommand: 'npm ci', workingDir: null, recordedBy: 'user' });
    });

    it('should clear setupCommand when null is passed', async () => {
      await kit.projectSettings.save('notes', { setupCommand: 'pnpm install', devCommand: DEV_COMMAND });

      const outcome = await kit.start.execute({ project: 'notes', setupCommand: null });

      expect(outcome).toMatchObject({ ok: true, view: { setupCommand: null, phase: 'start', recordedBy: 'user' } });
      expect(await kit.projectSettings.get('notes')).toMatchObject({ setupCommand: null, recordedBy: 'user' });
      expect(kit.processes.started[0].options.command).toBe('pnpm dev -- --port 5200');
    });

    it('should reuse the saved preview port for the project folder and keep it on a transient collision', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });

      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started[0].options.port).toBe(5200);
      expect((await kit.projectSettings.get('shop')).previewPort).toBe(5200);

      await kit.stop.execute({ project: 'shop' });
      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started[1].options.port).toBe(5200);

      await kit.stop.execute({ project: 'shop' });
      kit.network.takenPorts.add(5200);
      await kit.start.execute({ project: 'shop' });
      expect(kit.processes.started[2].options.port).toBe(5201);
      expect((await kit.projectSettings.get('shop')).previewPort).toBe(5200);

      await kit.stop.execute({ project: 'shop' });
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

      expect(outcome).toEqual({ ok: false, error: expect.stringContaining('has no folder yet') });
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

      const outcome = await kit.start.execute({ project, task, command: DEV_COMMAND });

      expect(outcome).toEqual({ ok: false, error: expect.stringContaining('Unknown task') });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse the task whose folder name the task folders reject', async () => {
      rs.spyOn(kit.taskFolders, 'exists').mockRejectedValue(new Error('Invalid task folder name'));

      await expect(kit.start.execute({ project: 'shop', task: TASK, command: DEV_COMMAND })).resolves.toEqual({ ok: false, error: expect.stringContaining('has no folder yet') });
      await expect(kit.listTasks.execute(PREVIEW_CONVERSATION)).resolves.toEqual([]);
    });

    it('should refuse a project with no dev command, whatever package manager its files suggest', async () => {
      const outcome = await kit.start.execute({ project: 'notes' });

      expect(outcome).toEqual({ ok: false, error: expect.stringContaining('no dev command') });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse an unknown project', async () => {
      await expect(kit.start.execute({ project: 'missing' })).resolves.toEqual({ ok: false, error: 'Unknown project "missing"' });
    });

    it('should build a bundled preview with the commands the project has', async () => {
      await kit.projectSettings.save('shop', { buildCommand: 'pnpm build', outputDir: 'out' });

      const outcome = await kit.start.execute({ project: 'shop', mode: 'bundled' });

      expect(outcome).toMatchObject({ ok: true, view: { mode: 'bundled', status: 'starting', buildCommand: 'pnpm build', outputDir: 'out' } });
      expect(kit.processes.started[0].options).toMatchObject({ directory: '/workspaces/shop', command: 'pnpm build' });
    });

    it('should keep the build command and output folder the user gives, and serve dist when none is set', async () => {
      kit.bundles.entries.add('/workspaces/notes/dist');

      const outcome = await kit.start.execute({ project: 'notes', mode: 'bundled', buildCommand: 'npm run build' });
      kit.processes.started[0].exit(0);
      await rs.waitFor(() => expect(kit.sessions.bundleDirectory('/workspaces/notes')).toBe('/workspaces/notes/dist'));

      expect(outcome).toMatchObject({ ok: true, view: { buildCommand: 'npm run build', outputDir: null } });
      expect(await kit.projectSettings.get('notes')).toMatchObject({ buildCommand: 'npm run build', outputDir: null });

      await kit.start.execute({ project: 'notes', mode: 'bundled', outputDir: 'build' });
      expect(await kit.projectSettings.get('notes')).toMatchObject({ outputDir: 'build' });
    });

    it('should refuse a bundled preview with no build command', async () => {
      await expect(kit.start.execute({ project: 'notes', mode: 'bundled' })).resolves.toEqual({ ok: false, error: expect.stringContaining('no build command') });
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

  describe('GetPreviewUseCase', () => {
    it('should describe a project with no preview as stopped, with its commands', async () => {
      await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND, buildCommand: 'pnpm build', outputDir: 'dist' });

      await expect(kit.get.execute({ project: 'shop' })).resolves.toEqual({
        ok: true,
        view: {
          folder: '/workspaces/shop',
          project: 'shop',
          mode: 'dev',
          revision: 0,
          status: 'stopped',
          setupCommand: null,
          devCommand: DEV_COMMAND,
          buildCommand: 'pnpm build',
          outputDir: 'dist',
          workingDir: null,
          recordedBy: null,
        },
      });
    });

    it('should describe the preview of a task apart from the one of its project', async () => {
      await kit.start.execute({ project: 'shop', task: TASK, command: DEV_COMMAND });

      await expect(kit.get.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: true, view: { task: TASK, status: 'starting' } });
      await expect(kit.get.execute({ project: 'shop' })).resolves.toMatchObject({ ok: true, view: { status: 'stopped' } });
    });

    it('should describe a bundled preview by its mode', async () => {
      await kit.start.execute({ project: 'notes', mode: 'bundled', buildCommand: 'pnpm build' });

      await expect(kit.get.execute({ project: 'notes', mode: 'bundled' })).resolves.toMatchObject({ ok: true, view: { mode: 'bundled', status: 'starting' } });
      await expect(kit.get.execute({ project: 'notes' })).resolves.toMatchObject({ ok: true, view: { mode: 'dev', status: 'stopped' } });
    });

    it('should refuse an unknown project', async () => {
      await expect(kit.get.execute({ project: 'missing' })).resolves.toEqual({ ok: false, error: 'Unknown project "missing"' });
    });
  });

  describe('StopPreviewUseCase', () => {
    it('should stop the preview of a project', async () => {
      await kit.start.execute({ project: 'notes', command: DEV_COMMAND });

      const outcome = await kit.stop.execute({ project: 'notes' });

      expect(outcome).toMatchObject({ ok: true, view: { status: 'stopped', devCommand: DEV_COMMAND } });
      expect(kit.processes.started[0].stopped).toBe(true);
    });

    it('should stop the preview of a task and keep the one of its project', async () => {
      await kit.start.execute({ project: 'shop', command: DEV_COMMAND });
      await kit.start.execute({ project: 'shop', task: TASK });

      const outcome = await kit.stop.execute({ project: 'shop', task: TASK });

      expect(outcome).toMatchObject({ ok: true, view: { task: TASK, status: 'stopped' } });
      expect(kit.processes.started.map(process => process.stopped)).toEqual([false, true]);
    });

    it('should refuse an unknown project', async () => {
      await expect(kit.stop.execute({ project: 'missing' })).resolves.toEqual({ ok: false, error: 'Unknown project "missing"' });
    });
  });

  describe('ListPreviewTasksUseCase', () => {
    it('should list the tasks of the conversation whose folder exists', async () => {
      await expect(kit.listTasks.execute(PREVIEW_CONVERSATION)).resolves.toEqual(['T-1']);
    });
  });
});
