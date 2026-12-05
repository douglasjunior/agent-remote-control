import { AppToServerMessage } from '@agent-remote-control/protocol/supervisor-message';
import { ChildProcess, fork } from 'node:child_process';


import { IServerLauncher, IServerProcess, ServerLaunch } from './server-launch.js';


type Fork = typeof fork;

/** Starts the server with `child_process.fork`, which opens the IPC channel the supervisor messages travel over. */
export class ForkServerLauncher implements IServerLauncher {
  constructor(
    private readonly forkProcess: Fork,
    private readonly baseEnv: NodeJS.ProcessEnv,
    private readonly platform: NodeJS.Platform,
  ) {}

  launch(launch: ServerLaunch): IServerProcess {
    const child = this.forkProcess(launch.entry, [], {
      execPath: launch.nodePath,
      env: { ...this.baseEnv, ...launch.env },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
      // A process group lets the app end the server and everything it started. On Windows `detached` opens a console.
      detached: this.platform !== 'win32',
    });
    return new ForkedServerProcess(child);
  }
}

class ForkedServerProcess implements IServerProcess {
  constructor(private readonly child: ChildProcess) {}

  get pid(): number | undefined {
    return this.child.pid;
  }

  send(message: AppToServerMessage): void {
    if (this.child.connected) {
      this.child.send(message);
    }
  }

  onMessage(listener: (message: unknown) => void): void {
    this.child.on('message', listener);
  }

  onOutput(listener: (source: 'stdout' | 'stderr', chunk: string) => void): void {
    this.child.stdout?.setEncoding('utf8').on('data', (chunk: string) => listener('stdout', chunk));
    this.child.stderr?.setEncoding('utf8').on('data', (chunk: string) => listener('stderr', chunk));
  }

  onExit(listener: (code: number | null) => void): void {
    // `error` can follow `exit` (a failed kill, a failed send), and either ends the process, so the first one counts.
    let exited = false;
    const once = (code: number | null) => {
      if (!exited) {
        exited = true;
        listener(code);
      }
    };
    this.child.on('error', () => once(null));
    this.child.on('exit', once);
  }
}
