import { describe, expect, it } from '@rstest/core';

import { FakeClientConnection } from './fake-client-connection.js';


describe('FakeClientConnection', () => {
  it('should stop delivering messages and closures to a listener that unsubscribed', () => {
    const connection = new FakeClientConnection();
    const messages: unknown[] = [];
    let closed = 0;
    const stopMessages = connection.onMessage(data => messages.push(data));
    const stopClose = connection.onClose(() => closed++);

    connection.receive('before');
    stopMessages();
    stopClose();
    connection.receive('after');
    connection.simulateClose();

    expect(messages).toEqual(['before']);
    expect(closed).toBe(0);
  });
});
