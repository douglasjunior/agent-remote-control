import { describe, expect, it } from '@rstest/core';

import { FakeSignalingSocket } from './fake-signaling-socket.js';


describe('FakeSignalingSocket', () => {
  it('should stop delivering messages and closures to listeners that unsubscribed', () => {
    const socket = new FakeSignalingSocket<string>();
    const messages: unknown[] = [];
    let closed = 0;
    const stopMessages = socket.onMessage(data => messages.push(data));
    const stopClose = socket.onClose(() => closed++);

    socket.receive('before');
    stopMessages();
    stopClose();
    socket.receive('after');
    socket.emitClose();

    expect(messages).toEqual(['before']);
    expect(closed).toBe(0);
  });
});
