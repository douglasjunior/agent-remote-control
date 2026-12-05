import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, rs } from '@rstest/core';

import { PreviewReloadNotifierService } from './preview-reload-notifier.service.js';


describe('PreviewReloadNotifierService', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should notify subscribed listeners and stop notifying after unsubscribe', async () => {
    const service = new PreviewReloadNotifierService();
    const received: string[] = [];
    const unsubscribe = service.onReload((event) => {
      received.push(`${event.project}:${event.task?.taskId ?? ''}`);
    });

    service.notify({ project: 'shop' });
    await rs.waitFor(() => expect(received).toEqual(['shop:']));

    unsubscribe();
    service.notify({ project: 'shop', task: { conversationId: 'c1', taskId: 'T-1' } });
    await rs.waitFor(() => expect(received).toEqual(['shop:']));
  });

  it('should log failing listeners and keep notifying the others', async () => {
    const errorSpy = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const service = new PreviewReloadNotifierService();
    const received: string[] = [];
    service.onReload(() => {
      throw new Error('boom');
    });
    service.onReload((event) => {
      received.push(event.project);
    });

    service.notify({ project: 'shop' });

    await rs.waitFor(() => expect(received).toEqual(['shop']));
    await rs.waitFor(() => expect(errorSpy).toHaveBeenCalledWith('preview_reload_listener_failed: boom'));
  });
});
