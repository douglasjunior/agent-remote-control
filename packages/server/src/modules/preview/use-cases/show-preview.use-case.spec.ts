import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { SHOW_PREVIEW_TIMEOUT_MS } from './show-preview.use-case.js';
import { PREVIEW_RELEASING_ERROR } from './start-preview.use-case.js';


const DEV_COMMAND = 'pnpm dev -- --port {port}';

describe('ShowPreviewUseCase', () => {
  let kit: ReturnType<typeof createPreviewKit>;

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    kit = createPreviewKit();
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  it('should start the project dev preview, wait until running, and notify focus', async () => {
    await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
    kit.network.listening.add(5200);

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });

    expect(outcome).toEqual({ ok: true, targetLabel: 'shop', project: 'shop' });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop' }]);
  });

  it('should resolve a task id to its project and task folder and notify focus with the task', async () => {
    await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
    kit.network.listening.add(5200);

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' });

    expect(outcome).toEqual({
      ok: true,
      targetLabel: 'shop (T-1)',
      project: 'shop',
      task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' },
    });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' } }]);
  });

  it('should return immediately when the preview is already running', async () => {
    await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
    kit.network.listening.add(5200);
    await kit.start.execute({ project: 'shop' });

    const outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });

    expect(outcome).toEqual({ ok: true, targetLabel: 'shop', project: 'shop' });
  });

  it('should wait for an async setup and return failure with logs when the preview fails', async () => {
    await kit.projectSettings.save('shop', { setupCommand: 'pnpm install', devCommand: DEV_COMMAND });

    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));

    kit.processes.started[0].print('ERR_PNPM missing lockfile');
    kit.processes.started[0].exit(1);

    const outcome = await pending;
    expect(outcome).toEqual({
      ok: false,
      error: 'The setup command stopped with exit code 1',
      logs: ['ERR_PNPM missing lockfile'],
    });
    expect(kit.focusNotifier.events).toEqual([]);
  });

  it('should fail without notifying when the target or dev command is missing', async () => {
    const unknownProject = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'missing' });
    const unknownTask = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-99' });
    const noCommand = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });

    expect(unknownProject).toMatchObject({ ok: false, error: 'Unknown project "missing"' });
    expect(unknownTask).toMatchObject({ ok: false, error: 'Unknown task "T-99"' });
    expect(noCommand).toMatchObject({ ok: false, error: expect.stringContaining('Read its manifest, lockfile and README, record the commands with `project_set_commands`') });
    expect(noCommand).toMatchObject({ ok: false, error: expect.stringContaining('then call `preview_show` again') });
    expect(kit.focusNotifier.events).toEqual([]);
  });

  it('should return the error of a start that is refused at once, without waiting', async () => {
    await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
    rs.spyOn(kit.start, 'execute').mockResolvedValueOnce({ ok: false, error: 'Task "T-1" has no folder yet' });

    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' })).resolves.toMatchObject({ ok: false, error: 'Task "T-1" has no folder yet' });

    expect(kit.processes.started).toHaveLength(0);
    expect(kit.focusNotifier.events).toEqual([]);
  });

  it('should fail without logs when the preview is stopped before it is ready', async () => {
    await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));

    await kit.sessions.stop('/workspaces/shop', 'shop', 'dev', undefined, 'idle');

    await expect(pending).resolves.toMatchObject({ ok: false, error: 'The preview stopped before it was ready.' });
  });

  it('should return still-starting and notify focus when the wait times out', async () => {
    await kit.projectSettings.save('shop', { setupCommand: 'pnpm install', devCommand: DEV_COMMAND });

    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop' });
    await rs.advanceTimersByTimeAsync(SHOW_PREVIEW_TIMEOUT_MS);

    await expect(pending).resolves.toEqual({
      ok: true,
      targetLabel: 'shop',
      project: 'shop',
      starting: true,
    });
    expect(kit.focusNotifier.events).toEqual([{ conversationId: PREVIEW_CONVERSATION, project: 'shop' }]);
  });

  it('should release its listener when cancelled by AbortSignal', async () => {
    await kit.projectSettings.save('shop', { setupCommand: 'pnpm install', devCommand: DEV_COMMAND });
    const controller = new AbortController();

    const pending = kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', signal: controller.signal });
    await rs.advanceTimersByTimeAsync(0);
    controller.abort();

    await expect(pending).resolves.toEqual({
      ok: true,
      targetLabel: 'shop',
      project: 'shop',
      starting: true,
    });
    expect(kit.focusNotifier.events).toEqual([]);

    const preAborted = new AbortController();
    preAborted.abort();
    await expect(kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', signal: preAborted.signal })).resolves.toEqual({
      ok: true,
      targetLabel: 'shop',
      project: 'shop',
      starting: true,
    });
  });

  it('should refuse preview_show while the task folder is being released', async () => {
    await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
    const folder = kit.taskFolders.resolvePath(PREVIEW_CONVERSATION, 'T-1');

    let outcome: unknown;
    await kit.sessions.duringRelease(folder, async () => {
      outcome = await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' });
      return { released: false };
    });

    expect(outcome).toMatchObject({ ok: false, ...PREVIEW_RELEASING_ERROR });
    expect(kit.processes.started).toHaveLength(0);
  });
});
