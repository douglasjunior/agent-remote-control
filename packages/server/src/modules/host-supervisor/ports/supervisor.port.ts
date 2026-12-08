import type { AppToServerMessage, ServerToAppMessage } from '@agent-remote-control/protocol/supervisor-message';


export const ISupervisorPort = Symbol('ISupervisorPort');

/** The app that started this server with `child_process.fork` (the desktop app), reached over the IPC channel. */
export interface ISupervisorPort {
  /** Whether an app supervises this server; false under Docker, `pnpm dev` and a plain `node dist/main.js`. */
  readonly attached: boolean;
  /** Dropped when no app supervises the server or the channel closed. */
  send(message: ServerToAppMessage): void;
  /** Every valid message of the app; a closed channel arrives as `shutdown`. Returns the unsubscribe function. */
  onMessage(listener: (message: AppToServerMessage) => void | Promise<void>): () => void;
}
