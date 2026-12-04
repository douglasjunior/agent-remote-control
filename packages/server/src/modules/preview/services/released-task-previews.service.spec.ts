import { TaskFoldersChangeNotifierService } from '../../workspace/services/task-folders-change-notifier.service.js';
import type { PreviewState } from '../models/preview-state.model.js';
import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { ReleasedTaskPreviewsService } from './released-task-previews.service.js';


const TASK = { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' };
const TASK_FOLDER = `/workspaces/.worktrees/${PREVIEW_CONVERSATION}/T-1`;

describe('ReleasedTaskPreviewsService', () => {
  let kit: ReturnType<typeof createPreviewKit>;
  let notifier: TaskFoldersChangeNotifierService;
  let service: ReleasedTaskPreviewsService;

  beforeEach(async () => {
    kit = createPreviewKit();
    notifier = new TaskFoldersChangeNotifierService();
    service = new ReleasedTaskPreviewsService(notifier, kit.taskFolders, kit.sessions);
    service.onModuleInit();
    await kit.projectSettings.save('shop', { devCommand: 'pnpm dev -- --port {port}', buildCommand: 'pnpm build' });
    await kit.open.execute({ project: 'shop', task: TASK });
    await kit.open.execute({ project: 'shop', task: TASK, mode: 'bundled' });
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('should stop the dev and the bundled preview of a task folder when it is released, and keep the others', async () => {
    await kit.open.execute({ project: 'shop' });
    const stops: PreviewState[] = [];
    kit.sessions.onChange(state => state.status === 'stopped' && stops.push(state));

    notifier.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'released' });

    await rs.waitFor(() => expect(kit.sessions.state(TASK_FOLDER, 'shop', 'dev').status).toBe('stopped'));
    expect(kit.sessions.state(TASK_FOLDER, 'shop', 'bundled').status).toBe('stopped');
    expect(stops).toEqual([expect.objectContaining({ reason: 'released', task: TASK }), expect.objectContaining({ reason: 'released', task: TASK })]);
    expect(kit.processes.started.map(process => process.stopped)).toEqual([true, true, false]);
  });

  it('should leave the previews alone when a folder is created, and after it unsubscribed', async () => {
    notifier.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'created' });
    service.onModuleDestroy();
    notifier.notify({ conversationId: PREVIEW_CONVERSATION, taskId: 'T-1', change: 'released' });

    await rs.waitFor(() => expect(kit.sessions.state(TASK_FOLDER, 'shop', 'dev').status).toBe('starting'));
    expect(kit.processes.started.every(process => !process.stopped)).toBe(true);
  });
});
