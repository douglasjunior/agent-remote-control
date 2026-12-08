import type { AppToServerMessage, ServerToAppMessage } from '@agent-remote-control/protocol/supervisor-message';

import type { ISupervisorPort } from '../ports/supervisor.port.js';


/** Records what the server sends and lets the spec play the app's messages with `receive`. */
export class FakeSupervisor implements ISupervisorPort {
  readonly sent: ServerToAppMessage[] = [];
  private readonly listeners = new Set<(message: AppToServerMessage) => void | Promise<void>>();

  constructor(readonly attached = true) {}

  send(message: ServerToAppMessage): void {
    this.sent.push(message);
  }

  onMessage(listener: (message: AppToServerMessage) => void | Promise<void>): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async receive(message: AppToServerMessage): Promise<void> {
    await Promise.all([...this.listeners].map(listener => listener(message)));
  }

  get listening(): number {
    return this.listeners.size;
  }
}
