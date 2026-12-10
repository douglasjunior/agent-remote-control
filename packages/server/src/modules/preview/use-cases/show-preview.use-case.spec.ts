import type { PreviewService, ProjectPreview } from '../../projects/models/project-preview.model.js';
import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { SHOW_PREVIEW_TIMEOUT_MS } from './show-preview.use-case.js';
import { PREVIEW_RELEASING_ERROR } from './start-preview.use-case.js';


const TASK = { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' };

function service(fields: Partial<PreviewService> & Pick<PreviewService, 'name' | 'command'>): PreviewService {
  return { directory: null, web: false, dependsOn: [], readyPort: null, buildCommand: null, outputDir: null, ...fields };
}

const PREVIEW: ProjectPreview = {
  setup: [],
  services: [
    service({ name: 'api', command: 'api --port {port}' }),
    service({ name: 'store', command: 'store --port {port}', web: true, dependsOn: ['api'] }),
    service({ name: 'admin', command: 'admin --port {port}', web: true, dependsOn: ['api'] }),
  ],
};

describe('ShowPreviewUseCase', () => {
  let kit: ReturnType<typeof createPreviewKit>;

  beforeEach(async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    kit = createPreviewKit();
    await kit.projectPreviews.save('shop', PREVIEW);
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
  });

  function listen(): void {
    [5200, 5201].forEach(port => kit.network.listening.add(port));
  }

  it('should start the first preview of the project with what it needs, wait until it runs, and focus it', async () => {
    listen();

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });

    expect(outcome).toEqual({ ok: true, targetLabel: 'shop', project: 'shop', service: 'store' });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'store' }]);
  });

  it('should show the preview it is asked for in the folder of a task', async () => {
    listen();

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', service: 'admin' });

    expect(outcome).toEqual({ ok: true, targetLabel: 'shop (T-1)', project: 'shop', task: TASK, service: 'admin' });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop', task: TASK, service: 'admin' }]);
  });

  it('should answer with the failure of a service the preview needs, and its logs', async () => {
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));

    kit.processes.started[0].print('Error: DATABASE_URL is not set');
    kit.processes.started[0].exit(1);

    await expect(pending).resolves.toEqual({
      ok: false,
      error: 'Service "api": The service stopped with exit code 1 before it was ready',
      logs: ['Error: DATABASE_URL is not set'],
    });
    expect(kit.focusNotifier.events).toEqual([]);
  });

  it('should answer with the failure of a setup step', async () => {
    await kit.projectPreviews.save('shop', { ...PREVIEW, setup: [{ name: 'install', command: 'pnpm install', directory: null }] });
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));

    kit.processes.started[0].print('ERR_PNPM missing lockfile');
    kit.processes.started[0].exit(1);

    await expect(pending).resolves.toEqual({
      ok: false,
      error: 'Setup step "install": The setup step "install" stopped with exit code 1',
      logs: ['ERR_PNPM missing lockfile'],
    });
  });

  it('should refuse an unknown target, a project with no preview and a preview the project does not have', async () => {
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'missing' })).resolves.toMatchObject({ ok: false, error: 'Unknown project "missing"' });
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-99' })).resolves.toMatchObject({ ok: false, error: 'Unknown task "T-99"' });
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'notes' })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('record its setup steps and services with `project_set_preview`, then call `preview_show` again'),
    });
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'api' })).resolves.toEqual({
      ok: false,
      error: 'Project "shop" has no web service "api". Its previews are: store, admin.',
    });
    expect(kit.focusNotifier.events).toEqual([]);
  });

  it('should return the error of a start that is refused at once, without waiting', async () => {
    rs.spyOn(kit.start, 'execute').mockResolvedValueOnce({ ok: false, error: 'Task "T-1" has no folder yet' });

    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' })).resolves.toMatchObject({ ok: false, error: 'Task "T-1" has no folder yet' });
    expect(kit.processes.started).toHaveLength(0);
  });

  it('should start again what failed when shown again, as after a fix', async () => {
    const failing = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));
    kit.processes.started[0].exit(1);
    await expect(failing).resolves.toMatchObject({ ok: false });
    listen();

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });

    expect(outcome).toEqual({ ok: true, targetLabel: 'shop', project: 'shop', service: 'store' });
    expect(kit.processes.started.map(process => process.options.command)).toEqual(['api --port 5200', 'api --port 5200', 'store --port 5201']);
  });

  it('should fail without logs when the preview is stopped before it is ready', async () => {
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));

    await kit.runs.stop('/workspaces/shop', 'dev', 'idle');

    await expect(pending).resolves.toEqual({ ok: false, error: 'The preview stopped before it was ready.' });
  });

  it('should return still-starting and focus it when the wait times out', async () => {
    await kit.projectPreviews.save('shop', { ...PREVIEW, setup: [{ name: 'install', command: 'pnpm install', directory: null }] });
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.advanceTimersByTimeAsync(SHOW_PREVIEW_TIMEOUT_MS);

    await expect(pending).resolves.toEqual({ ok: true, targetLabel: 'shop', project: 'shop', service: 'store', starting: true });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'store' }]);
  });

  it('should release its listener when cancelled, without focusing', async () => {
    const controller = new AbortController();

    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', signal: controller.signal });
    await rs.advanceTimersByTimeAsync(0);
    controller.abort();

    await expect(pending).resolves.toEqual({ ok: true, targetLabel: 'shop', project: 'shop', service: 'store', starting: true });
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', signal: preAborted.signal })).resolves.toMatchObject({ starting: true });
    expect(kit.focusNotifier.events).toEqual([]);
  });

  it('should refuse while the task folder is being released', async () => {
    const folder = kit.taskFolders.resolvePath(PREVIEW_CONVERSATION, 'T-1');

    let outcome: unknown;
    await kit.runs.duringRelease(folder, async () => {
      outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' });
      return { released: false };
    });

    expect(outcome).toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
    expect(kit.processes.started).toHaveLength(0);
  });
});
