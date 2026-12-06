import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { execFile, execFileSync, type ChildProcess } from 'node:child_process';

import type { ChildProcessRegistration, IChildProcessRegistryPort } from '../ports/child-process-registry.port.js';


/** How long a child may take to end after `SIGTERM` before it is killed, and again how long a kill may take to show. */
const GRACE_MS = 3_000;

/**
 * Ends the children of the server with everything they started, which a signal to the child alone would leave running
 * (a package manager that starts a bundler, a shell that starts a build). A child that leads its own process group is
 * signalled through the group; the descendants are read from `ps` before the first signal, since they are no longer
 * reachable from the child once it dies, and every signal also goes to each of them.
 */
@Injectable()
export class ChildProcessRegistryService implements IChildProcessRegistryPort, OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ChildProcessRegistryService.name);
  private readonly children = new Map<ChildProcess, boolean>();
  private readonly killOnExit = () => {
    for (const [child, leadsGroup] of this.children) {
      this.signal(child, leadsGroup, new Set(), 'SIGKILL');
    }
  };

  /** A server that dies without running its shutdown hooks takes its children with it. */
  onModuleInit(): void {
    process.once('exit', this.killOnExit);
  }

  async onApplicationShutdown(): Promise<void> {
    process.off('exit', this.killOnExit);
    const running = [...this.children.keys()];
    if (running.length > 0) {
      this.logger.log(`child_processes_stopping: count=${running.length}`);
    }
    await Promise.all(running.map(child => this.terminate(child)));
  }

  register(child: ChildProcess, { leadsGroup = false }: ChildProcessRegistration = {}): void {
    this.children.set(child, leadsGroup);
    child.once('close', () => void this.children.delete(child));
    child.once('error', () => {
      if (child.pid === undefined) {
        this.children.delete(child);
      }
    });
  }

  terminate(child: ChildProcess): Promise<void> {
    const leadsGroup = this.children.get(child);
    if (leadsGroup === undefined) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const descendants = new Set<number>();
      const timers: NodeJS.Timeout[] = [];
      const finish = () => {
        timers.forEach(clearTimeout);
        resolve();
      };
      timers.push(setTimeout(() => this.signal(child, leadsGroup, descendants, 'SIGKILL'), GRACE_MS), setTimeout(finish, GRACE_MS * 2));
      child.once('close', finish);
      this.signal(child, leadsGroup, descendants, process.platform === 'win32' ? 'SIGKILL' : 'SIGTERM');
    });
  }

  private signal(child: ChildProcess, leadsGroup: boolean, descendants: Set<number>, name: NodeJS.Signals): void {
    const pid = child.pid;
    if (pid === undefined) {
      return;
    }
    if (process.platform === 'win32') {
      if (child.exitCode === null && child.signalCode === null) {
        execFile('taskkill', ['/T', '/F', '/PID', String(pid)], () => undefined);
      }
      return;
    }
    this.collectDescendants(pid, descendants);
    this.send(leadsGroup ? -pid : pid, name);
    for (const descendant of descendants) {
      this.send(descendant, name);
    }
  }

  private send(pid: number, name: NodeJS.Signals): void {
    try {
      process.kill(pid, name);
    } catch {
      // The process is already gone.
    }
  }

  private collectDescendants(root: number, found: Set<number>): void {
    let table: string;
    try {
      table = execFileSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8' });
    } catch {
      return;
    }
    const rows = table.split('\n').map(line => line.trim().split(/\s+/).map(Number)).filter(row => row.length === 2 && row.every(Number.isInteger));
    const tree = new Set([root, ...found]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [pid, ppid] of rows) {
        if (tree.has(ppid!) && !tree.has(pid!)) {
          tree.add(pid!);
          found.add(pid!);
          grew = true;
        }
      }
    }
  }
}
