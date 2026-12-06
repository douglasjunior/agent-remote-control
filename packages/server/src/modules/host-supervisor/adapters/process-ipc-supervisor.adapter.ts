import { type AppToServerMessage, appToServerMessageSchema, type ServerToAppMessage } from '@agent-remote-control/protocol/supervisor-message';
import { Logger } from '@nestjs/common';

import type { ISupervisorPort } from '../ports/supervisor.port.js';


/** The part of `process` that carries the IPC channel `child_process.fork` opens. */
export type IpcChannel = {
  readonly connected?: boolean;
  send?(message: unknown): boolean;
  on(event: 'message' | 'disconnect', listener: (...args: unknown[]) => void): unknown;
  off(event: 'message' | 'disconnect', listener: (...args: unknown[]) => void): unknown;
};

/**
 * The IPC channel to the app that forked this server. The channel closes when that app exits, crashed or not, so a
 * closed channel reads as `shutdown`: the server never outlives the app that started it.
 */
export class ProcessIpcSupervisorAdapter implements ISupervisorPort {
  readonly attached = true;
  private readonly logger = new Logger(ProcessIpcSupervisorAdapter.name);

  constructor(private readonly channel: IpcChannel) {}

  send(message: ServerToAppMessage): void {
    if (this.channel.connected) {
      this.channel.send?.(message);
    }
  }

  onMessage(listener: (message: AppToServerMessage) => void | Promise<void>): () => void {
    const deliver = (message: AppToServerMessage) => {
      Promise.resolve().then(() => listener(message)).catch((error: unknown) => {
        this.logger.error(`supervisor_listener_failed: type=${message.type} error=${error instanceof Error ? error.message : String(error)}`);
      });
    };
    const onMessage = (raw: unknown) => {
      const parsed = appToServerMessageSchema.safeParse(raw);
      if (parsed.success) {
        deliver(parsed.data);
      } else {
        this.logger.warn('supervisor_message_invalid');
      }
    };
    const onDisconnect = () => deliver({ type: 'shutdown' });
    this.channel.on('message', onMessage);
    this.channel.on('disconnect', onDisconnect);
    return () => {
      this.channel.off('message', onMessage);
      this.channel.off('disconnect', onDisconnect);
    };
  }
}
