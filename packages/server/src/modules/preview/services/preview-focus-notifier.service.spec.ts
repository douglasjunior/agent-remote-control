import { Logger } from '@nestjs/common';

import { PreviewFocusNotifierService } from './preview-focus-notifier.service.js';


describe('PreviewFocusNotifierService', () => {
  it('should notify registered listeners, unsubscribe cleanly, and isolate failing listeners', async () => {
    const errorSpy = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const service = new PreviewFocusNotifierService();
    const received: string[] = [];

    const unsub1 = service.onFocus(() => {
      throw new Error('boom');
    });
    const unsub2 = service.onFocus((event) => {
      received.push(`${event.conversationId}:${event.project}`);
    });

    service.notify({ conversationId: 'c1', project: 'shop', service: 'web' });
    await Promise.resolve();
    await Promise.resolve();

    expect(received).toEqual(['c1:shop']);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('preview_focus_listener_failed: boom'));

    unsub1();
    unsub2();
    service.notify({ conversationId: 'c1', project: 'shop', service: 'web' });
    await Promise.resolve();
    expect(received).toEqual(['c1:shop']);
  });
});
