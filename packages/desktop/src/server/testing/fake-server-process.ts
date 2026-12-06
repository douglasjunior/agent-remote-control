import { AppToServerMessage } from '@agent-remote-control/protocol/supervisor-message';

import { IServerLauncher, IServerProcess, ServerLaunch } from '../server-launch.js';
import { OutputSource } from '../server-output.js';
import { ITimers } from '../server-supervisor.js';


/** A server process the test plays: it records what the app sends and says what the server would. */
export class FakeServerProcess implements IServerProcess {
  sent: AppToServerMessage[] = [];
  private messageListener: (message: unknown) => void = () => undefined;
  private outputListener: (source: OutputSource, chunk: string) => void = () => undefined;
  private exitListener: (code: number | null) => void = () => undefined;

  constructor(
    readonly pid: number | undefined,
    private readonly exitsOnShutdown: boolean,
  ) {}

  send(message: AppToServerMessage) {
    this.sent.push(message);
    if (this.exitsOnShutdown && message.type === 'shutdown') {
      this.exit(0);
    }
  }

  onMessage(listener: (message: unknown) => void) {
    this.messageListener = listener;
  }

  onOutput(listener: (source: OutputSource, chunk: string) => void) {
    this.outputListener = listener;
  }

  onExit(listener: (code: number | null) => void) {
    this.exitListener = listener;
  }

  receive(message: unknown) {
    this.messageListener(message);
  }

  print(source: OutputSource, chunk: string) {
    this.outputListener(source, chunk);
  }

  exit(code: number | null) {
    this.exitListener(code);
  }
}

export class FakeServerLauncher implements IServerLauncher {
  launches: ServerLaunch[] = [];
  processes: FakeServerProcess[] = [];
  /** Whether the next processes leave when told to shut down. */
  exitsOnShutdown = true;
  /** Whether the next processes have no pid, as one that failed to start. */
  pidless = false;
  private nextPid = 100;

  launch(launch: ServerLaunch) {
    this.launches.push(launch);
    const process = new FakeServerProcess(this.pidless ? undefined : this.nextPid++, this.exitsOnShutdown);
    this.processes.push(process);
    return process;
  }

  get current() {
    return this.processes.at(-1)!;
  }
}

/** Timers that run only when the test says so. */
export class ManualTimers implements ITimers {
  pending = new Map<number, { callback: () => void; delayMs: number }>();
  private next = 1;

  set(callback: () => void, delayMs: number) {
    const handle = this.next++;
    this.pending.set(handle, { callback, delayMs });
    return handle;
  }

  clear(handle: unknown) {
    this.pending.delete(handle as number);
  }

  /** Runs the earliest pending timer. */
  fire() {
    const [handle, timer] = [...this.pending.entries()][0];
    this.pending.delete(handle);
    timer.callback();
  }

  get delays() {
    return [...this.pending.values()].map(timer => timer.delayMs);
  }
}
