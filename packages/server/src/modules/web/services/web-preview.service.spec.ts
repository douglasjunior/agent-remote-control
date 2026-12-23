import { Logger } from '@nestjs/common';

import { createPreviewKit, PREVIEW_CONVERSATION } from '../../preview/testing/create-preview-kit.js';
import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { previewService } from '../../projects/testing/project-preview.fixture.js';
import { TaskFoldersChangeNotifierService } from '../../workspace/services/task-folders-change-notifier.service.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebPreviewService } from './web-preview.service.js';


const PREVIEW: ProjectPreview = {
  setup: [],
  services: [
    previewService({ name: 'api', command: 'api --port {port}' }),
    previewService({ name: 'store', command: 'store --port {port}', web: true, dependsOn: ['api'], buildCommand: 'pnpm build' }),
    previewService({ name: 'admin', command: 'admin --port {port}', web: true, dependsOn: ['api'] }),
  ],
};
const TASK = { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' };

describe('WebPreviewService', () => {
  let kit: ReturnType<typeof createPreviewKit>;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let previews: WebPreviewService;
  let folderChanges: TaskFoldersChangeNotifierService;

  beforeEach(async () => {
    kit = createPreviewKit(['shop', 'notes']);
    const registry = new WebConnectionRegistryService();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    await kit.projectPreviews.save('shop', PREVIEW);
    folderChanges = new TaskFoldersChangeNotifierService();
    previews = new WebPreviewService(kit.open, kit.start, kit.listTasks, kit.issueTicket, kit.choose, kit.listChoices, kit.runs, kit.projectPreviews, registry, kit.focusNotifier, kit.reloadNotifier, kit.choices, folderChanges);
    previews.onModuleInit();
  });

  afterEach(() => {
    previews.onModuleDestroy();
    rs.restoreAllMocks();
  });

  const states = (connection: FakeClientConnection) => connection.sent.filter(event => event.type === 'preview.state');

  it('should answer an open of a project with no preview as not configured, and start nothing', async () => {
    await previews.handle(requester, { type: 'preview.open', project: 'notes' });

    expect(requester.sent).toEqual([{ type: 'preview.state', project: 'notes', mode: 'dev', configured: false, previews: [], state: { status: 'stopped', reason: 'not-started' } }]);
    expect(kit.processes.started).toHaveLength(0);
  });

  it('should answer an open with the previews the project offers, and tell every connection each change', async () => {
    await previews.handle(requester, { type: 'preview.open', project: 'shop', service: 'admin' });

    expect(requester.sent).toContainEqual({
      type: 'preview.state',
      project: 'shop',
      mode: 'dev',
      configured: true,
      previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }],
      state: { status: 'active', setup: [], services: [{ name: 'api', web: false, dependsOn: [], phases: ['start'], status: 'waiting' }, { name: 'admin', web: true, dependsOn: ['api'], phases: ['start'], status: 'waiting' }] },
    });
    await rs.waitFor(() => expect(states(other).length).toBeGreaterThan(0));
    expect(states(other).at(-1)).toMatchObject({ project: 'shop', previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }] });
  });

  it('should tell the services of a running preview, a stop and its reason', async () => {
    kit.network.listening.add(5200);
    kit.network.listening.add(5201);
    await previews.handle(requester, { type: 'preview.open', project: 'shop' });
    await rs.waitFor(() => expect(states(other).at(-1)).toMatchObject({ state: { status: 'active', services: [{ status: 'running' }, { status: 'running', proxyPort: 5202 }] } }));

    await kit.runs.stop('/workspaces/shop', 'dev', 'idle');

    expect(states(other).at(-1)).toMatchObject({ state: { status: 'stopped', reason: 'idle' } });
  });

  it('should tell every connection what failed in a service, without its output', async () => {
    await previews.handle(requester, { type: 'preview.retry', project: 'shop', service: 'store' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));
    kit.processes.started[0].print('boom');
    kit.processes.started[0].exit(2);

    await rs.waitFor(() => expect(states(other).at(-1)).toMatchObject({
      state: { status: 'active', services: [{ name: 'api', status: 'failed', phase: 'start', error: 'The service stopped with exit code 2 before it was ready' }, { name: 'store', status: 'failed' }] },
    }));
    expect(JSON.stringify(states(other))).not.toContain('boom');
  });

  it('should rebuild a bundled service, and refuse one that has no build', async () => {
    await previews.handle(requester, { type: 'preview.rebuild', project: 'shop', service: 'store' });
    await previews.handle(requester, { type: 'preview.rebuild', project: 'shop', service: 'admin' });

    expect(requester.sent[0]).toMatchObject({ type: 'preview.state', mode: 'bundled', previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }] });
    expect(requester.sent.at(-1)).toMatchObject({ type: 'preview.refused', project: 'shop', mode: 'bundled', service: 'admin', code: 'preview.noBuildCommand' });
  });

  it('should tell every connection when an agent records the preview of a project again', async () => {
    await kit.projectPreviews.save('notes', PREVIEW);

    await rs.waitFor(() => expect(other.sent).toEqual([
      {
        type: 'preview.changed',
        project: 'notes',
        previews: [{ name: 'store', bundled: true }, { name: 'admin', bundled: false }],
      },
    ]));

    previews.onModuleDestroy();
    await kit.projectPreviews.save('notes', PREVIEW);
    expect(other.sent).toHaveLength(1);
  });

  it('should log a recorded preview it cannot read and go on', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const get = rs.spyOn(kit.projectPreviews, 'get');

    get.mockRejectedValueOnce(new Error('database is locked'));
    await kit.projectPreviews.save('notes', PREVIEW);
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_change_broadcast_failed: database is locked'));

    get.mockRejectedValueOnce('locked');
    await kit.projectPreviews.save('notes', PREVIEW);
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_change_broadcast_failed: locked'));
  });

  it('should tell every connection the task folders of a conversation when one is created or released', async () => {
    folderChanges.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'released' });

    await rs.waitFor(() => expect(other.sent).toEqual([{ type: 'preview.targets', conversationId: PREVIEW_CONVERSATION, taskIds: ['T-1'] }]));

    previews.onModuleDestroy();
    folderChanges.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'created' });
    expect(other.sent).toHaveLength(1);
  });

  it('should answer a task preview command with the task, and refuse one without a folder to the requester only', async () => {
    await previews.handle(requester, { type: 'preview.open', project: 'shop', task: TASK });
    await previews.handle(requester, { type: 'preview.retry', project: 'shop', task: { ...TASK, taskId: 'T-2' }, mode: 'dev' });
    await previews.handle(requester, { type: 'preview.open', project: 'missing' });

    expect(requester.sent[0]).toMatchObject({ type: 'preview.state', project: 'shop', task: TASK });
    expect(requester.sent.at(-2)).toMatchObject({ type: 'preview.refused', project: 'shop', task: { ...TASK, taskId: 'T-2' }, mode: 'dev', reason: expect.stringContaining('no folder yet') });
    expect(requester.sent.at(-1)).toMatchObject({ type: 'preview.refused', project: 'missing', reason: 'Unknown project "missing"', code: 'preview.unknownProject' });
    expect(other.sent.some(event => event.type === 'preview.refused')).toBe(false);
  });

  it('should list the tasks of a conversation that have a folder', async () => {
    await previews.handle(requester, { type: 'preview.targets', conversationId: PREVIEW_CONVERSATION });

    expect(requester.sent).toEqual([{ type: 'preview.targets', conversationId: PREVIEW_CONVERSATION, taskIds: ['T-1'] }]);
  });

  it('should answer the previews the conversation chose to the requester only', async () => {
    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'admin');
    await kit.choices.save('web-2', 'shop', 'store');
    other.sent.length = 0;
    requester.sent.length = 0;

    await previews.handle(requester, { type: 'preview.choices', conversationId: PREVIEW_CONVERSATION });

    expect(requester.sent).toEqual([{ type: 'preview.choices', conversationId: PREVIEW_CONVERSATION, choices: { shop: 'admin' } }]);
    expect(other.sent).toEqual([]);
  });

  it('should keep the preview a person chose and tell every connection the choices of the conversation', async () => {
    await previews.handle(requester, { type: 'preview.choose', conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'admin' });

    expect(await kit.choices.all(PREVIEW_CONVERSATION)).toEqual({ shop: 'admin' });
    await rs.waitFor(() => expect(other.sent).toEqual([{ type: 'preview.choices', conversationId: PREVIEW_CONVERSATION, choices: { shop: 'admin' } }]));
    expect(requester.sent).toEqual([{ type: 'preview.choices', conversationId: PREVIEW_CONVERSATION, choices: { shop: 'admin' } }]);
  });

  it('should tell every connection the choice an agent makes by showing a preview', async () => {
    kit.network.listening.add(5200);
    kit.network.listening.add(5201);

    await kit.show.execute({ conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'admin' });

    await rs.waitFor(() => expect(other.sent).toContainEqual({ type: 'preview.choices', conversationId: PREVIEW_CONVERSATION, choices: { shop: 'admin' } }));
  });

  it('should refuse a choice of an unknown project or of a preview the project does not have, to the requester only', async () => {
    await previews.handle(requester, { type: 'preview.choose', conversationId: PREVIEW_CONVERSATION, project: 'missing', service: 'admin' });
    await previews.handle(requester, { type: 'preview.choose', conversationId: PREVIEW_CONVERSATION, project: 'shop', service: 'api' });

    expect(requester.sent).toEqual([
      expect.objectContaining({ type: 'preview.refused', project: 'missing', service: 'admin', code: 'preview.unknownProject' }),
      expect.objectContaining({ type: 'preview.refused', project: 'shop', service: 'api', code: 'preview.unknownService' }),
    ]);
    expect(other.sent).toEqual([]);
    expect(await kit.choices.all(PREVIEW_CONVERSATION)).toEqual({});
  });

  it('should log choices it cannot read and go on, and stop telling them once destroyed', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    rs.spyOn(kit.choices, 'all').mockRejectedValueOnce(new Error('database is locked')).mockRejectedValueOnce('locked');

    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'admin');
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_choices_broadcast_failed: database is locked'));
    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'store');
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_choices_broadcast_failed: locked'));

    previews.onModuleDestroy();
    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'admin');
    expect(other.sent).toEqual([]);
  });

  it('should issue a ticket for a running web service to the requester only, and refuse one that does not run', async () => {
    await previews.handle(requester, { type: 'preview.ticket', requestId: 'req-1', project: 'shop', service: 'store', host: 'arc.local' });
    expect(requester.sent[0]).toMatchObject({ type: 'preview.refused', requestId: 'req-1', project: 'shop', mode: 'dev', service: 'store', reason: 'This preview is not running', code: 'preview.notRunning' });

    kit.network.listening.add(5200);
    kit.network.listening.add(5201);
    await previews.handle(requester, { type: 'preview.open', project: 'shop', task: TASK });
    await rs.waitFor(() => expect(kit.runs.servicePort('/workspaces/.worktrees/web-1/T-1', 'store')).toBe(5201));

    await previews.handle(requester, { type: 'preview.ticket', requestId: 'req-2', project: 'shop', task: TASK, service: 'store', host: 'arc.local' });
    expect(requester.sent.at(-1)).toEqual({ type: 'preview.ticket', requestId: 'req-2', project: 'shop', task: TASK, service: 'store', port: 6200, ticket: 'ticket-6200-1' });
    expect(other.sent.some(event => event.type === 'preview.ticket')).toBe(false);
  });

  it('should broadcast a focus with the preview it names', () => {
    kit.focusNotifier.notify({ conversationId: PREVIEW_CONVERSATION, project: 'shop', task: TASK, service: 'admin' });

    expect(other.sent).toContainEqual({ type: 'preview.focus', conversationId: PREVIEW_CONVERSATION, target: { project: 'shop', task: TASK }, service: 'admin' });
  });

  it('should broadcast a reload until destroyed', () => {
    kit.reloadNotifier.notify({ project: 'shop' });
    kit.reloadNotifier.notify({ project: 'shop', task: TASK });

    expect(requester.sent).toContainEqual({ type: 'preview.reload', project: 'shop' });
    expect(other.sent).toContainEqual({ type: 'preview.reload', project: 'shop', task: TASK });

    previews.onModuleDestroy();
    const before = requester.sent.length;
    kit.reloadNotifier.notify({ project: 'shop' });
    expect(requester.sent).toHaveLength(before);
  });

  it('should log a change it cannot describe and go on', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const get = rs.spyOn(kit.projectPreviews, 'get');
    await previews.handle(requester, { type: 'preview.open', project: 'shop' });
    get.mockRejectedValueOnce(new Error('database is locked'));

    await kit.runs.stop('/workspaces/shop', 'dev', 'idle');
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_broadcast_failed: database is locked'));

    await previews.handle(requester, { type: 'preview.open', project: 'shop' });
    get.mockRejectedValueOnce('locked');
    await kit.runs.stop('/workspaces/shop', 'dev', 'idle');
    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('preview_broadcast_failed: locked'));
  });
});
