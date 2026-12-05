import { Logger } from '@nestjs/common';
import { EventEmitter } from 'node:events';


import { type IpcChannel, ProcessIpcSupervisorAdapter } from './process-ipc-supervisor.adapter.js';


class FakeChannel extends EventEmitter implements IpcChannel {
  connected = true;
  readonly sent: unknown[] = [];

  send(message: unknown): boolean {
    this.sent.push(message);
    return true;
  }
}

describe('ProcessIpcSupervisorAdapter', () => {
  let channel: FakeChannel;
  let adapter: ProcessIpcSupervisorAdapter;

  beforeEach(() => {
    channel = new FakeChannel();
    adapter = new ProcessIpcSupervisorAdapter(channel);
  });

  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should be attached and send while the channel is connected', () => {
    adapter.send({ type: 'restart' });
    channel.connected = false;
    adapter.send({ type: 'restart' });

    expect(adapter.attached).toBe(true);
    expect(channel.sent).toEqual([{ type: 'restart' }]);
  });

  it('should deliver valid messages, drop invalid ones and stop after unsubscribing', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const received: unknown[] = [];
    const unsubscribe = adapter.onMessage((message) => {
      received.push(message);
    });

    channel.emit('message', { type: 'setting', key: 'PORT', value: 4318 });
    channel.emit('message', { type: 'exit' });
    await rs.waitFor(() => expect(received).toHaveLength(1));
    unsubscribe();
    channel.emit('message', { type: 'shutdown' });

    expect(received).toEqual([{ type: 'setting', key: 'PORT', value: 4318 }]);
    expect(warn).toHaveBeenCalledWith('supervisor_message_invalid');
    expect(channel.listenerCount('message')).toBe(0);
    expect(channel.listenerCount('disconnect')).toBe(0);
  });

  it('should read a closed channel as shutdown', async () => {
    const received: unknown[] = [];
    adapter.onMessage((message) => {
      received.push(message);
    });

    channel.emit('disconnect');

    await rs.waitFor(() => expect(received).toEqual([{ type: 'shutdown' }]));
  });

  it.each([new Error('boom'), 'boom'])('should log a listener that fails with %s', async (failure) => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    adapter.onMessage(() => Promise.reject(failure));

    channel.emit('message', { type: 'shutdown' });

    await rs.waitFor(() => expect(error).toHaveBeenCalledWith('supervisor_listener_failed: type=shutdown error=boom'));
  });
});
