import { serverToAppMessageSchema, ServerToAppMessage } from '@agent-remote-control/protocol/supervisor-message';

import { IServerLauncher, IServerProcess, ServerLaunch } from './server-launch.js';
import { OutputSource } from './server-output.js';


export interface ITimers {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
}

export interface IServerOutputSink {
  write(source: OutputSource, chunk: string): void;
  hide(secret: string): void;
}

/**
 * What the supervisor tells the app: the server's messages the app acts on, that the server is being stopped to start again
 * (`stopping`) or for good (`closing`), that it crashed (`down`, a restart is scheduled) and that it keeps failing (`failed`).
 */
export type SupervisorEvent =
  | Exclude<ServerToAppMessage, { type: 'restart' | 'activity' }>
  | { type: 'stopping' }
  | { type: 'closing' }
  | { type: 'down' }
  | { type: 'failed' };

export type ServerSupervisorOptions = {
  launcher: IServerLauncher;
  /** Read at every start, so a restart picks up the projects folder the person changed and the port picked last. */
  launch: () => ServerLaunch;
  output: IServerOutputSink;
  killTree: (pid: number) => Promise<void>;
  timers: ITimers;
  /** The wait before each restart after a crash. A crash after the last one gives up. */
  backoffMs?: readonly number[];
  shutdownDeadlineMs?: number;
  /** How long a server must stay up after `ready` before earlier crashes stop counting. */
  stableAfterMs?: number;
  /**
   * Whether the tree can still be ended once the server exited. A process group outlives its leader; on Windows the
   * tree is reachable only through a live parent, and the pid may already belong to another process.
   */
  killsAfterExit?: boolean;
};

const DEFAULT_BACKOFF_MS = [1_000, 5_000, 30_000];
const DEFAULT_SHUTDOWN_DEADLINE_MS = 10_000;
const DEFAULT_STABLE_AFTER_MS = 60_000;

type Listener = (event: SupervisorEvent) => void;

/** Runs the server as a child process: starts it, restarts it after a crash, and stops it with its whole process tree. */
export class ServerSupervisor {
  private readonly listeners = new Set<Listener>();
  private readonly backoffMs: readonly number[];
  private readonly shutdownDeadlineMs: number;
  private readonly stableAfterMs: number;
  private readonly killsAfterExit: boolean;
  private child?: IServerProcess;
  private stopping?: Promise<void>;
  private shuttingDown = false;
  private resolveExit?: () => void;
  private retryTimer?: unknown;
  private stableTimer?: unknown;
  private failures = 0;
  private closed = false;
  private reportedTurns = 0;

  constructor(private readonly options: ServerSupervisorOptions) {
    this.backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
    this.shutdownDeadlineMs = options.shutdownDeadlineMs ?? DEFAULT_SHUTDOWN_DEADLINE_MS;
    this.stableAfterMs = options.stableAfterMs ?? DEFAULT_STABLE_AFTER_MS;
    this.killsAfterExit = options.killsAfterExit ?? true;
  }

  /** The turns the running server reported, which stopping it interrupts; 0 while no server runs. */
  get runningTurns(): number {
    return this.reportedTurns;
  }

  subscribe(listener: Listener): void {
    this.listeners.add(listener);
  }

  start(): void {
    if (this.closed || this.child || this.retryTimer !== undefined) {
      return;
    }
    const child = this.options.launcher.launch(this.options.launch());
    this.child = child;
    child.onOutput((source, chunk) => this.options.output.write(source, chunk));
    child.onMessage(message => this.handleMessage(child, message));
    child.onExit(() => this.handleExit(child));
  }

  /** Starts again after the failures ended in `failed`, as "Try again" asks. */
  retry(): void {
    this.failures = 0;
    this.start();
  }

  /** Stops the server and starts it again, with the configuration as it is now. */
  async restart(): Promise<void> {
    if (this.child && !this.stopping) {
      this.emit({ type: 'stopping' });
    }
    await this.stop();
    this.start();
  }

  /** Stops the server for good: the app is quitting. */
  async close(): Promise<void> {
    if (!this.closed) {
      this.closed = true;
      this.emit({ type: 'closing' });
    }
    await this.stop();
  }

  private async stop(): Promise<void> {
    this.clearStableTimer();
    if (this.retryTimer !== undefined) {
      this.options.timers.clear(this.retryTimer);
      this.retryTimer = undefined;
    }
    if (!this.stopping && this.child) {
      this.stopping = this.shutDown(this.child).finally(() => {
        this.stopping = undefined;
        this.shuttingDown = false;
      });
    }
    await this.stopping;
  }

  private async shutDown(child: IServerProcess): Promise<void> {
    this.shuttingDown = true;
    this.reportedTurns = 0;
    const exited = new Promise<void>((resolve) => {
      this.resolveExit = resolve;
    });
    child.send({ type: 'shutdown' });
    const exitedInTime = await this.waitForExit(exited);
    this.child = undefined;
    // A server that missed the deadline is still alive, so the tree is reachable on every platform. Agent CLIs and dev
    // servers a server that did exit left behind share its process group.
    if (!exitedInTime || this.killsAfterExit) {
      await this.killTree(child);
    }
  }

  private async waitForExit(exited: Promise<void>): Promise<boolean> {
    let deadline: unknown;
    const expired = new Promise<boolean>((resolve) => {
      deadline = this.options.timers.set(() => resolve(false), this.shutdownDeadlineMs);
    });
    const exitedInTime = await Promise.race([exited.then(() => true), expired]);
    this.options.timers.clear(deadline);
    return exitedInTime;
  }

  private async killTree(child: IServerProcess): Promise<void> {
    if (child.pid !== undefined) {
      await this.options.killTree(child.pid);
    }
  }

  private handleMessage(child: IServerProcess, raw: unknown): void {
    const parsed = serverToAppMessageSchema.safeParse(raw);
    if (child !== this.child || this.shuttingDown || !parsed.success) {
      return;
    }
    const message = parsed.data;
    if (message.type === 'restart') {
      void this.restart();
      return;
    }
    if (message.type === 'activity') {
      this.reportedTurns = message.runningTurns;
      return;
    }
    if (message.type === 'ready') {
      this.clearStableTimer();
      this.stableTimer = this.options.timers.set(() => {
        this.stableTimer = undefined;
        this.failures = 0;
      }, this.stableAfterMs);
      this.options.output.hide(message.token);
    }
    this.emit(message);
  }

  private handleExit(child: IServerProcess): void {
    if (child !== this.child) {
      return;
    }
    if (this.shuttingDown) {
      this.resolveExit?.();
      return;
    }
    this.child = undefined;
    this.reportedTurns = 0;
    this.clearStableTimer();
    if (this.killsAfterExit) {
      void this.killTree(child);
    }
    this.failures++;
    if (this.failures > this.backoffMs.length) {
      this.emit({ type: 'failed' });
      return;
    }
    this.emit({ type: 'down' });
    this.retryTimer = this.options.timers.set(() => {
      this.retryTimer = undefined;
      this.start();
    }, this.backoffMs[this.failures - 1]);
  }

  private clearStableTimer(): void {
    if (this.stableTimer !== undefined) {
      this.options.timers.clear(this.stableTimer);
      this.stableTimer = undefined;
    }
  }

  private emit(event: SupervisorEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
