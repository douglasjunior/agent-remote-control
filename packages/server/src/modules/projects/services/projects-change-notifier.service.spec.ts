import { Logger } from '@nestjs/common';

import { ProjectsChangeNotifierService } from './projects-change-notifier.service.js';


describe('ProjectsChangeNotifierService', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should notify every listener and stop telling one that unsubscribed', async () => {
    const notifier = new ProjectsChangeNotifierService();
    const first = rs.fn();
    const second = rs.fn();
    const unsubscribe = notifier.onChange(first);
    notifier.onChange(second);

    notifier.notify();
    await rs.waitFor(() => expect(second).toHaveBeenCalledTimes(1));
    expect(first).toHaveBeenCalledTimes(1);

    unsubscribe();
    notifier.notify();
    await rs.waitFor(() => expect(second).toHaveBeenCalledTimes(2));
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('should log a failing listener and still notify the others', async () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const notifier = new ProjectsChangeNotifierService();
    const after = rs.fn();
    notifier.onChange(() => {
      throw new Error('boom');
    });
    notifier.onChange(async () => {
      throw 'async boom';
    });
    notifier.onChange(after);

    notifier.notify();

    await rs.waitFor(() => expect(error).toHaveBeenCalledTimes(2));
    expect(error).toHaveBeenCalledWith('projects_listener_failed: boom');
    expect(error).toHaveBeenCalledWith('projects_listener_failed: async boom');
    expect(after).toHaveBeenCalledTimes(1);
  });
});
