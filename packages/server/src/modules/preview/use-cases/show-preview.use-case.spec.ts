import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { SHOW_PREVIEW_TIMEOUT_MS } from '../constants/preview-limits.constant.js';
import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { PREVIEW_RELEASING_ERROR } from './start-preview.use-case.js';


const TASK = { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' };

const PREVIEW: ProjectPreview = {
  setup: [],
  services: [
    previewService({ name: 'api', command: 'api --port {port}' }),
    previewService({ name: 'store', command: 'store --port {port}', web: true, dependsOn: ['api'] }),
    previewService({ name: 'admin', command: 'admin --port {port}', web: true, dependsOn: ['api'] }),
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

  it('should wait for a setup run again under a service that runs, and say so when the wait ends first', async () => {
    await kit.projectPreviews.save('shop', { ...PREVIEW, setup: [{ name: 'install', command: 'pnpm install', directory: null }] });
    listen();
    const first = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));
    kit.processes.started[0].exit(0);
    await expect(first).resolves.toEqual({ ok: true, targetLabel: 'shop', project: 'shop', service: 'store' });

    kit.fingerprints.defaultFingerprint = 'fp-changed';
    const second = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', timeoutMs: 1_000 });
    await rs.advanceTimersByTimeAsync(1_000);

    await expect(second).resolves.toMatchObject({ ok: true, starting: { progress: 'setup step "install" is running' } });
  });

  it('should show the preview it is asked for in the folder of a task', async () => {
    listen();

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', service: 'admin' });

    expect(outcome).toEqual({ ok: true, targetLabel: 'shop (T-1)', project: 'shop', task: TASK, service: 'admin' });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop', task: TASK, service: 'admin' }]);
  });

  it('should show the preview the conversation chose when none is named, for a project and for a task folder alike', async () => {
    [5200, 5201, 5202, 5203, 5204, 5205].forEach(port => kit.network.listening.add(port));
    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'admin');

    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' })).resolves.toMatchObject({ ok: true, service: 'admin' });
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' })).resolves.toMatchObject({ ok: true, service: 'admin', task: TASK });

    expect(kit.focusNotifier.events.map(event => event.service)).toEqual(['admin', 'admin']);
    await expect(kit.choices.all(PREVIEW_CONVERSATION)).resolves.toEqual({ shop: 'admin' });
  });

  it('should make the named preview the choice of the conversation, and leave the other conversations alone', async () => {
    listen();
    await kit.choices.save('web-2', 'shop', 'store');

    await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'admin' });

    await expect(kit.choices.all(PREVIEW_CONVERSATION)).resolves.toEqual({ shop: 'admin' });
    await expect(kit.choices.all('web-2')).resolves.toEqual({ shop: 'store' });
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' })).resolves.toMatchObject({ service: 'admin' });
  });

  it('should show the first preview while the chosen one is not offered, and keep that choice', async () => {
    listen();
    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'retired');

    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' })).resolves.toMatchObject({ ok: true, service: 'store' });

    await expect(kit.choices.get(PREVIEW_CONVERSATION, 'shop')).resolves.toBe('retired');
  });

  it('should keep the choice when the named preview does not exist', async () => {
    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'store');

    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'nope' })).resolves.toMatchObject({ ok: false });

    await expect(kit.choices.get(PREVIEW_CONVERSATION, 'shop')).resolves.toBe('store');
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

  it('should answer with the logs of a failing service without the values stored for the project', async () => {
    await kit.variablesPort.update('shop', () => ({
      change: { services: ['api'], rows: [{ service: 'api', key: 'DATABASE_URL', value: 's3cret-value' }] },
      result: undefined,
    }));
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));

    kit.processes.started[0].print('connect failed: s3cret-value');
    kit.processes.started[0].exit(1);

    const outcome = await pending;
    expect(outcome).toMatchObject({ ok: false, logs: ['connect failed: •••'] });
    expect(JSON.stringify(outcome)).not.toContain('s3cret-value');
  });

  it('should answer with only the error code of a service whose process cannot start', async () => {
    rs.spyOn(kit.processes, 'start').mockImplementation(() => {
      throw Object.assign(new Error('spawn E2BIG with s3cret-value'), { code: 'E2BIG' });
    });

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });

    expect(outcome).toMatchObject({ ok: false, error: 'Service "api": The preview could not start: E2BIG' });
    expect(JSON.stringify(outcome)).not.toContain('s3cret-value');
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
      error: 'Project "notes" has no preview recorded: its setup steps and services are recorded with `project_set_preview` before it can be shown.',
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

  it('should return still-starting with the setup step that runs, and focus it, when the wait times out', async () => {
    await kit.projectPreviews.save('shop', { ...PREVIEW, setup: [{ name: 'install', command: 'pnpm install', directory: null }] });
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.advanceTimersByTimeAsync(SHOW_PREVIEW_TIMEOUT_MS);

    await expect(pending).resolves.toEqual({ ok: true, targetLabel: 'shop', project: 'shop', service: 'store', starting: { progress: 'setup step "install" is running' } });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'store' }]);
  });

  it('should name the first service it needs that does not run yet, the shown one last', async () => {
    kit.network.listening.add(5200);
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', timeoutMs: 1_000 });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(2));
    await rs.advanceTimersByTimeAsync(1_000);

    await expect(pending).resolves.toMatchObject({ starting: { progress: 'service "store" is in its start phase' } });
  });

  it('should release its listener when cancelled, without focusing', async () => {
    const controller = new AbortController();

    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', signal: controller.signal });
    await rs.advanceTimersByTimeAsync(0);
    controller.abort();

    await expect(pending).resolves.toEqual({ ok: true, targetLabel: 'shop', project: 'shop', service: 'store', starting: { progress: 'service "api" is in its start phase' } });
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', signal: preAborted.signal })).resolves.toMatchObject({ starting: { progress: 'service "api" is in its start phase' } });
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
