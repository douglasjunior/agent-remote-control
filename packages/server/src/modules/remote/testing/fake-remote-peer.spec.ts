import { describe, expect, it } from '@rstest/core';

import { FakeRemoteChannel } from './fake-remote-peer.js';


describe('FakeRemoteChannel', () => {
  it('should stop reporting the closure to a listener that unsubscribed', () => {
    const channel = new FakeRemoteChannel();
    let closed = 0;
    const stop = channel.onClose(() => closed++);

    channel.emitClose();
    stop();
    channel.emitClose();

    expect(closed).toBe(1);
  });
});
