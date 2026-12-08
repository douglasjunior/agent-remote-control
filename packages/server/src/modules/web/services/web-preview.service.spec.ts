import { Logger } from '@nestjs/common';

import { createPreviewKit, PREVIEW_CONVERSATION } from '../../preview/testing/create-preview-kit.js';
import { TaskFoldersChangeNotifierService } from '../../workspace/services/task-folders-change-notifier.service.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebPreviewService } from './web-preview.service.js';


const DEV_COMMAND = 'pnpm dev -- --port {port}';

describe('WebPreviewService', () => {
  let kit: ReturnType<typeof createPreviewKit>;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let service: WebPreviewService;
  let folderChanges: TaskFoldersChangeNotifierService;

  beforeEach(async () => {
    kit = createPreviewKit(['shop', 'notes']);
    const registry = new WebConnectionRegistryService();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    await kit.projectSettings.save('shop', { devCommand: DEV_COMMAND });
    folderChanges = new TaskFoldersChangeNotifierService();
    service = new WebPreviewService(kit.open, kit.start, kit.listTasks, kit.issueTicket, kit.sessions, kit.projectSettings, registry, kit.focusNotifier, kit.reloadNotifier, folderChanges);
    service.onModuleInit();
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('should answer an open of a project with no command as not configured, and start nothing', async () => {
    await service.handle(requester, { type: 'preview.open', project: 'notes' });

    expect(requester.sent).toEqual([{ type: 'preview.state', project: 'notes', status: 'stopped', reason: 'not-started', configured: false, mode: 'dev', revision: 0 }]);
    expect(kit.processes.started).toHaveLength(0);
  });

  it('should tell every connection when a preview starts', async () => {
    await service.handle(requester, { type: 'preview.open', project: 'shop' });
    await rs.waitFor(() => expect(other.sent).toHaveLength(1));

    const expected = {
      type: 'preview.state',
      project: 'shop',
      status: 'starting',
      phase: 'start',
      configured: true,
      mode: 'dev',
      revision: 0,
    };
    expect(other.sent).toEqual([expected]);
    expect(requester.sent).toContainEqual(expected);
  });

  it('should tell every connection what failed, with the output', async () => {
    await service.handle(requester, { type: 'preview.retry', project: 'shop' });
    kit.processes.started[0].print('boom');
    kit.processes.started[0].exit(2);
    await rs.waitFor(() => expect(other.sent).toHaveLength(2));

    expect(other.sent[1]).toMatchObject({
      type: 'preview.state',
      project: 'shop',
      status: 'failed',
      phase: 'start',
      error: 'The dev server stopped with exit code 2 before the preview was ready',
      logs: ['boom'],
      logsCut: false,
      configured: true,
      mode: 'dev',
      revision: 0,
    });
  });

  it('should tell that the output of a failure was cut when it was too long', async () => {
    await service.handle(requester, { type: 'preview.retry', project: 'shop' });
    kit.processes.started[0].print(`${'x'.repeat(100_000)}\nlast`);
    kit.processes.started[0].exit(2);
    await rs.waitFor(() => expect(other.sent).toHaveLength(2));

    expect(other.sent[1]).toMatchObject({ status: 'failed', logsCut: true });
  });

  it('should tell every connection the URL once the dev server answers, and when it is stopped', async () => {
    kit.network.listening.add(5200);
    await service.handle(requester, { type: 'preview.retry', project: 'shop' });
    await rs.waitFor(() => expect(other.sent.map(event => event.type === 'preview.state' && event.status)).toEqual(['starting', 'running']));

    await kit.sessions.stop('/workspaces/shop', 'shop', 'dev', undefined, 'idle');
    await rs.waitFor(() => expect(other.sent).toHaveLength(3));

    expect(other.sent[1]).toMatchObject({ status: 'running', proxyPort: 5201 });
    expect(other.sent[2]).toMatchObject({ status: 'stopped', reason: 'idle' });
  });

  it('should tell every connection when the commands of a project change, so open panels open it', async () => {
    await kit.projectSettings.save('notes', { devCommand: DEV_COMMAND });
    await kit.projectSettings.save('notes', { previewPort: 5300 });

    expect(other.sent).toEqual([{ type: 'preview.commands', project: 'notes' }]);

    service.onModuleDestroy();
    await kit.projectSettings.save('notes', { buildCommand: 'pnpm build' });
    expect(other.sent).toHaveLength(1);
  });

  it('should tell every connection the task folders of a conversation when one is created or released', async () => {
    folderChanges.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'released' });

    await rs.waitFor(() => expect(other.sent).toEqual([{ type: 'preview.targets', conversationId: PREVIEW_CONVERSATION, taskIds: ['T-1'] }]));

    kit.taskFolders.existing.clear();
    folderChanges.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'released' });
    await rs.waitFor(() => expect(other.sent).toHaveLength(2));
    expect(other.sent[1]).toEqual({ type: 'preview.targets', conversationId: PREVIEW_CONVERSATION, taskIds: [] });

    service.onModuleDestroy();
    folderChanges.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'created' });
    expect(other.sent).toHaveLength(2);
  });

  it('should refuse a command for an unknown project, to the requester only', async () => {
    await service.handle(requester, { type: 'preview.open', project: 'missing' });

    expect(requester.sent).toMatchObject([{ type: 'preview.refused', project: 'missing', reason: 'Unknown project "missing"' }]);
    expect(other.sent).toEqual([]);
  });

  it('should log a change it cannot describe and go on', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await service.handle(requester, { type: 'preview.retry', project: 'shop' });
    await rs.waitFor(() => expect(other.sent).toHaveLength(1));
    const get = rs.spyOn(kit.projectSettings, 'get').mockRejectedValueOnce(new Error('database is locked'));

    kit.processes.started[0].exit(1);
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_broadcast_failed: database is locked'));
    await service.handle(requester, { type: 'preview.retry', project: 'shop' });
    get.mockRejectedValueOnce('locked');
    kit.processes.started[1].exit(1);
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_broadcast_failed: locked'));

    expect(other.sent.filter(event => event.type === 'preview.state' && event.status === 'failed')).toEqual([]);
  });

  it('should answer a task preview command with the task, and refuse one without a folder', async () => {
    const task = { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' };

    await service.handle(requester, { type: 'preview.open', project: 'shop', task });
    await service.handle(requester, { type: 'preview.retry', project: 'shop', task: { ...task, taskId: 'T-2' }, mode: 'dev' });

    expect(requester.sent[0]).toMatchObject({ type: 'preview.state', project: 'shop', task, status: 'starting' });
    expect(requester.sent.at(-1)).toMatchObject({ type: 'preview.refused', project: 'shop', task: { ...task, taskId: 'T-2' }, mode: 'dev', reason: expect.stringContaining('no folder yet') });
  });

  it('should build a bundled preview on a rebuild, and refuse a rebuild with no build command', async () => {
    await service.handle(requester, { type: 'preview.rebuild', project: 'shop' });
    await kit.projectSettings.save('shop', { buildCommand: 'pnpm build' });
    await service.handle(requester, { type: 'preview.rebuild', project: 'shop' });

    expect(requester.sent[0]).toMatchObject({ type: 'preview.refused', mode: 'bundled' });
    expect(requester.sent.at(-1)).toMatchObject({ type: 'preview.state', mode: 'bundled', status: 'starting', configured: true });
  });

  it('should list the tasks of a conversation that have a folder', async () => {
    await service.handle(requester, { type: 'preview.targets', conversationId: PREVIEW_CONVERSATION });

    expect(requester.sent).toEqual([{ type: 'preview.targets', conversationId: PREVIEW_CONVERSATION, taskIds: ['T-1'] }]);
  });

  it('should issue a preview ticket to the requester only and refuse when not running', async () => {
    await service.handle(requester, { type: 'preview.ticket', requestId: 'req-1', project: 'shop', host: 'arc.local' });
    expect(requester.sent[0]).toMatchObject({ type: 'preview.refused', requestId: 'req-1', project: 'shop', mode: 'dev', reason: 'This preview is not running' });

    kit.network.listening.add(5200);
    await service.handle(requester, { type: 'preview.retry', project: 'shop' });
    await rs.waitFor(() => expect(other.sent.map(event => event.type === 'preview.state' && event.status)).toEqual(['starting', 'running']));

    await service.handle(requester, { type: 'preview.ticket', requestId: 'req-1', project: 'shop', host: 'arc.local' });
    expect(requester.sent.at(-1)).toEqual({ type: 'preview.ticket', requestId: 'req-1', project: 'shop', port: 5201, ticket: 'ticket-5201-1' });
    expect(other.sent.some(event => event.type === 'preview.ticket')).toBe(false);
  });

  it('should broadcast preview.focus to all connections when focusNotifier notifies', () => {
    kit.focusNotifier.notify({ conversationId: PREVIEW_CONVERSATION, project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' } });

    const expected = {
      type: 'preview.focus',
      conversationId: PREVIEW_CONVERSATION,
      target: { project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' } },
    };
    expect(requester.sent).toContainEqual(expected);
    expect(other.sent).toContainEqual(expected);
  });

  it('should broadcast preview.reload to all connections when reloadNotifier notifies and stop after destroy', () => {
    kit.reloadNotifier.notify({ project: 'shop' });
    kit.reloadNotifier.notify({ project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' } });

    expect(requester.sent).toContainEqual({ type: 'preview.reload', project: 'shop' });
    expect(other.sent).toContainEqual({ type: 'preview.reload', project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' } });

    service.onModuleDestroy();
    const before = requester.sent.length;
    kit.reloadNotifier.notify({ project: 'shop' });
    expect(requester.sent).toHaveLength(before);
  });
});
