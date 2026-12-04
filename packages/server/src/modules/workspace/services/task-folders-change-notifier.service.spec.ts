import { Logger } from '@nestjs/common';

import { TaskFoldersChangeNotifierService } from './task-folders-change-notifier.service.js';


describe('TaskFoldersChangeNotifierService', () => {
  const change = { conversationId: 'c1', taskId: 'T-1', change: 'released' } as const;

  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should tell every listener the change and stop telling one that unsubscribed', async () => {
    const notifier = new TaskFoldersChangeNotifierService();
    const first = rs.fn();
    const second = rs.fn();
    const unsubscribe = notifier.onChange(first);
    notifier.onChange(second);

    notifier.notify(change);
    await rs.waitFor(() => expect(second).toHaveBeenCalledWith(change));
    unsubscribe();
    notifier.notify(change);

    await rs.waitFor(() => expect(second).toHaveBeenCalledTimes(2));
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('should log a failing listener and still tell the others', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const notifier = new TaskFoldersChangeNotifierService();
    const after = rs.fn();
    notifier.onChange(() => {
      throw new Error('boom');
    });
    notifier.onChange(async () => {
      throw 'async boom';
    });
    notifier.onChange(after);

    notifier.notify(change);

    await rs.waitFor(() => expect(error).toHaveBeenCalledTimes(2));
    expect(error).toHaveBeenCalledWith('task_folder_listener_failed: boom');
    expect(error).toHaveBeenCalledWith('task_folder_listener_failed: async boom');
    expect(after).toHaveBeenCalledTimes(1);
  });
});
