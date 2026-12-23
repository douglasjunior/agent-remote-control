import { Logger } from '@nestjs/common';

import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { PREVIEW_CLOSING_ERROR, PREVIEW_NOT_CONFIGURED_ERROR, PREVIEW_RELEASING_ERROR } from './start-preview.use-case.js';


const TASK = { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' };
const TASK_FOLDER = `/workspaces/.worktrees/${PREVIEW_CONVERSATION}/T-1`;

/** A backend and two fronts that call it; only the store has a build. */
const PREVIEW: ProjectPreview = {
  setup: [],
  services: [
    previewService({ name: 'api', command: 'api --port {port}' }),
    previewService({ name: 'store', command: 'store --port {port}', web: true, dependsOn: ['api'], buildCommand: 'pnpm build' }),
    previewService({ name: 'admin', command: 'admin --port {port}', web: true, dependsOn: ['api'] }),
  ],
};

async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await rs.advanceTimersByTimeAsync(0);
  }
}

describe('the preview use cases', () => {
  let kit: ReturnType<typeof createPreviewKit>;

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    kit = createPreviewKit();
    [5200, 5201, 5202, 5300].forEach(port => kit.network.listening.add(port));
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
  });

  const commands = () => kit.processes.started.map(process => process.options.command);

  describe('StartPreviewUseCase', () => {
    it('should start the first preview of the project with the services it needs, in its folder', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);

      const outcome = await kit.start.execute({ project: 'shop', action: 'open' });
      await settle();

      expect(outcome).toEqual({
        ok: true,
        view: {
          folder: '/workspaces/shop',
          project: 'shop',
          mode: 'dev',
          configured: true,
          previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }],
          run: { status: 'active', setup: [], services: [{ name: 'api', web: false, dependsOn: [], phases: ['start'], status: 'waiting' }, { name: 'store', web: true, dependsOn: ['api'], phases: ['start'], status: 'waiting' }] },
        },
      });
      expect(commands()).toEqual(['api --port 5200', 'store --port 5201']);
      expect(kit.processes.started[0].options.directory).toBe('/workspaces/shop');
    });

    it('should keep the ports a project folder\'s services were given, and reuse them', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);
      await kit.projectPreviews.savePort('shop', 'api', 5300);

      await kit.start.execute({ project: 'shop', service: 'admin', action: 'open' });
      await settle();

      expect(commands()).toEqual(['api --port 5300', 'admin --port 5200']);
      expect(await kit.projectPreviews.ports('shop')).toEqual(new Map([['api', 5300], ['admin', 5200]]));
    });

    it('should log a port it could not keep, and still run the preview', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);
      rs.spyOn(kit.projectPreviews, 'savePort').mockRejectedValue(new Error('disk full'));
      const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await kit.start.execute({ project: 'shop', action: 'open' });
      await settle();

      expect(warn).toHaveBeenCalledWith('preview_port_save_failed: disk full');
      expect(commands()).toHaveLength(2);
    });

    it('should give a task folder free ports and keep none', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);

      const outcome = await kit.start.execute({ project: 'shop', task: TASK, action: 'open' });
      await settle();

      expect(outcome).toMatchObject({ ok: true, view: { folder: TASK_FOLDER, task: TASK } });
      expect(kit.processes.started[0].options.directory).toBe(TASK_FOLDER);
      expect(await kit.projectPreviews.ports('shop')).toEqual(new Map());
    });

    it('should refuse a preview the project does not have', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);

      await expect(kit.start.execute({ project: 'shop', service: 'api', action: 'open' })).resolves.toMatchObject({
        ok: false,
        error: 'Project "shop" has no preview named "api"',
        code: 'preview.unknownService',
      });
    });

    it.each(['open', 'retry'] as const)('should answer the %s of a preview without a build in bundled mode with what the project offers, and start nothing', async (action) => {
      await kit.projectPreviews.save('shop', PREVIEW);

      await expect(kit.start.execute({ project: 'shop', mode: 'bundled', service: 'admin', action })).resolves.toEqual({
        ok: true,
        view: { folder: '/workspaces/shop', project: 'shop', mode: 'bundled', configured: true, previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }], run: { status: 'stopped', reason: 'not-started' } },
      });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse the rebuild of a preview without a build', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);

      await expect(kit.start.execute({ project: 'shop', mode: 'bundled', service: 'admin', action: 'rebuild' })).resolves.toMatchObject({
        ok: false,
        error: 'Service "admin" has no build command, so it has no bundled preview',
        code: 'preview.noBuildCommand',
      });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse a project that has recorded no preview, or none with a page', async () => {
      await expect(kit.start.execute({ project: 'notes', action: 'open' })).resolves.toMatchObject({ ok: false, ...PREVIEW_NOT_CONFIGURED_ERROR });
      await kit.projectPreviews.save('notes', { setup: [], services: [previewService({ name: 'api', command: 'serve --port {port}' })] });
      await expect(kit.start.execute({ project: 'notes', action: 'open' })).resolves.toMatchObject({ ok: false, ...PREVIEW_NOT_CONFIGURED_ERROR });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should build the opened preview alone in bundled mode, and build it again on a rebuild', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);
      kit.bundles.entries.add('/workspaces/shop/dist');

      const outcome = await kit.start.execute({ project: 'shop', mode: 'bundled', action: 'open' });
      await settle();
      kit.processes.started[0].exit(0);
      await settle();
      await kit.start.execute({ project: 'shop', mode: 'bundled', service: 'store', action: 'rebuild' });
      await settle();

      expect(outcome).toMatchObject({ ok: true, view: { mode: 'bundled', previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }] } });
      expect(commands()).toEqual(['pnpm build', 'pnpm build']);
    });

    it('should start again the failed services of the preview on a retry, and leave the running ones', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);
      await kit.start.execute({ project: 'shop', action: 'open' });
      await settle();
      kit.processes.started[0].exit(1);
      await settle();

      await kit.start.execute({ project: 'shop', service: 'store', action: 'retry' });
      await settle();

      expect(commands()).toEqual(['api --port 5200', 'store --port 5201', 'api --port 5200']);
    });

    it.each([
      ['a task that is not on the board', { ...TASK, taskId: 'T-9' }, 'Unknown task'],
      ['a feature', { ...TASK, taskId: 'F-1' }, 'Unknown task'],
      ['a task of another conversation', { ...TASK, conversationId: 'other' }, 'Unknown task'],
      ['a name that is not a folder name', { ...TASK, taskId: '../..' }, 'Unknown task'],
      ['a task that has no folder yet', { ...TASK, taskId: 'T-2' }, 'has no folder yet'],
    ])('should refuse %s', async (_name, task, error) => {
      await kit.projectPreviews.save('shop', PREVIEW);

      await expect(kit.start.execute({ project: 'shop', task, action: 'open' })).resolves.toMatchObject({ ok: false, error: expect.stringContaining(error) });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse a task of another project', async () => {
      await kit.projectPreviews.save('notes', PREVIEW);

      await expect(kit.start.execute({ project: 'notes', task: TASK, action: 'open' })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('Unknown task') });
    });

    it('should refuse the task whose folder name the task folders reject', async () => {
      rs.spyOn(kit.taskFolders, 'exists').mockRejectedValue(new Error('Invalid task folder name'));
      await kit.projectPreviews.save('shop', PREVIEW);

      await expect(kit.start.execute({ project: 'shop', task: TASK, action: 'open' })).resolves.toMatchObject({ ok: false, error: expect.stringContaining('has no folder yet') });
      await expect(kit.listTasks.execute(PREVIEW_CONVERSATION)).resolves.toEqual([]);
    });

    it('should start nothing once the server is shutting down, which an open meets too', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);
      await kit.runs.onModuleDestroy();

      await expect(kit.start.execute({ project: 'shop', action: 'open' })).resolves.toMatchObject({ ok: false, ...PREVIEW_CLOSING_ERROR });
      await expect(kit.open.execute({ project: 'shop' })).resolves.toMatchObject({ ok: false, ...PREVIEW_CLOSING_ERROR });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should refuse an unknown project', async () => {
      await expect(kit.start.execute({ project: 'missing', action: 'open' })).resolves.toMatchObject({ ok: false, error: 'Unknown project "missing"' });
    });
  });

  describe('OpenPreviewUseCase', () => {
    it('should describe a project that has recorded no preview as stopped and not configured, and start nothing', async () => {
      await expect(kit.open.execute({ project: 'notes' })).resolves.toEqual({
        ok: true,
        view: { folder: '/workspaces/notes', project: 'notes', mode: 'dev', configured: false, previews: [], run: { status: 'stopped', reason: 'not-started' } },
      });
      expect(kit.processes.started).toHaveLength(0);
    });

    it('should start the preview it is asked for, and keep what runs when asked again', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);

      await kit.open.execute({ project: 'shop', service: 'admin' });
      await settle();
      await kit.open.execute({ project: 'shop', service: 'admin' });
      await settle();

      expect(commands()).toEqual(['api --port 5200', 'admin --port 5201']);
    });

    it('should leave a failed service failed until a retry', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);
      await kit.open.execute({ project: 'shop' });
      await settle();
      kit.processes.started[1].exit(1);
      await settle();

      const outcome = await kit.open.execute({ project: 'shop' });

      expect(outcome).toMatchObject({ ok: true, view: { run: { status: 'active', services: [{ name: 'api' }, { name: 'store', status: 'failed' }] } } });
      expect(commands()).toHaveLength(2);
    });

    it('should open the preview of a task apart from the one of its project', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);

      await kit.open.execute({ project: 'shop' });
      await kit.open.execute({ project: 'shop', task: TASK });
      await settle();

      expect(kit.processes.started.map(process => process.options.directory).sort()).toEqual([TASK_FOLDER, TASK_FOLDER, '/workspaces/shop', '/workspaces/shop']);
    });

    it('should count as someone looking, which keeps a running preview from stopping as idle', async () => {
      const touch = rs.spyOn(kit.runs, 'touch');
      await kit.projectPreviews.save('shop', PREVIEW);

      await kit.open.execute({ project: 'shop' });

      expect(touch).toHaveBeenCalledWith('/workspaces/shop', 'dev');
    });

    it('should refuse open, start, retry and rebuild while the task folder is being released', async () => {
      await kit.projectPreviews.save('shop', PREVIEW);

      await kit.runs.duringRelease(TASK_FOLDER, async () => {
        await expect(kit.open.execute({ project: 'shop', task: TASK })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        await expect(kit.start.execute({ project: 'shop', task: TASK, action: 'retry' })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
        await expect(kit.start.execute({ project: 'shop', task: TASK, mode: 'bundled', action: 'rebuild' })).resolves.toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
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
