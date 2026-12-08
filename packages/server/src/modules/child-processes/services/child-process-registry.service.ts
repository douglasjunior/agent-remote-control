import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { execFile, execFileSync, type ChildProcess } from 'node:child_process';

import type { ChildProcessRegistration, IChildProcessRegistryPort } from '../ports/child-process-registry.port.js';
import { isWindows } from '../utils/platform.util.js';
import { parseProcessTable, PROCESS_TABLE_ARGS } from '../utils/process-table.util.js';


/** How long a tree may take to end after `SIGTERM` before it is killed, and again how long the kill may take to show. */
const GRACE_MS = 3_000;
const POLL_MS = 100;
const TABLE_EVERY_POLLS = 10;

/** The descendants of a child by pid, with the start time each had when it was seen: a pid that shows another start time belongs to a later process. */
type Descendants = Map<number, string>;

/**
 * Ends the children of the server with everything they started, which a signal to the child alone would leave running
 * (a package manager that starts a bundler, a shell that starts a build). A child that leads its own process group is
 * signalled through the group; the descendants are read from `ps` before the first signal, since they are no longer
 * reachable from the child once it dies, and every signal also goes to each of them.
 *
 * The termination lasts until the child closed and every descendant is gone. What ignored `SIGTERM` is killed once the
 * grace period passes, so a dev server or a bundler that traps the signal does not outlive the server.
 */
@Injectable()
export class ChildProcessRegistryService implements IChildProcessRegistryPort, OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(ChildProcessRegistryService.name);
  private readonly children = new Map<ChildProcess, boolean>();
  private readonly killOnExit = () => {
    for (const [child, leadsGroup] of this.children) {
      this.killNow(child, leadsGroup);
    }
  };

  /** A server that dies without running its shutdown hooks takes its children with it. */
  onModuleInit(): void {
    process.once('exit', this.killOnExit);
  }

  async onApplicationShutdown(): Promise<void> {
    const running = [...this.children.keys()];
    if (running.length > 0) {
      this.logger.log(`child_processes_stopping: count=${running.length}`);
    }
    try {
      await Promise.all(running.map(child => this.terminate(child)));
    } finally {
      process.off('exit', this.killOnExit);
    }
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

  async terminate(child: ChildProcess): Promise<void> {
    const leadsGroup = this.children.get(child);
    if (leadsGroup === undefined || child.pid === undefined) {
      return;
    }
    if (isWindows()) {
      this.taskkill(child);
      await this.waitUntil(() => !this.children.has(child), GRACE_MS * 2);
      return;
    }
    await this.endTree(child, child.pid, leadsGroup);
  }

  private async endTree(child: ChildProcess, pid: number, leadsGroup: boolean): Promise<void> {
    const descendants: Descendants = new Map();
    let readable = true;
    const refresh = (): number[] => {
      if (!readable) {
        return [...descendants.keys()];
      }
      try {
        return this.refresh(pid, this.children.has(child), descendants);
      } catch (error) {
        readable = false;
        this.warnUnreadable(pid, error);
        return [...descendants.keys()];
      }
    };
    // Polling asks each known pid with signal 0, which costs nothing. The process table, a blocking `ps`, is read once a
    // second at most: it tells a zombie or a pid another process took over, which signal 0 counts as alive, and it
    // confirms that nothing new started before the tree counts as ended.
    let polls = 0;
    const quiet = () => !this.children.has(child)
      && (this.countAlive(descendants) === 0 || (++polls % TABLE_EVERY_POLLS === 0 && refresh().length === 0));
    const ended = async () => await this.waitUntil(quiet, GRACE_MS) && refresh().length === 0;

    this.signal(pid, leadsGroup, refresh(), 'SIGTERM');
    if (await ended()) {
      return;
    }
    const left = refresh();
    this.signal(pid, leadsGroup && (this.children.has(child) || left.length > 0), left, 'SIGKILL');
    if (!await ended()) {
      this.logger.warn(`child_process_survived_kill: pid=${pid} descendants=${refresh().join(',')}`);
    }
  }

  /** How many of the descendants still exist, dropping the ones that are gone. */
  private countAlive(descendants: Descendants): number {
    for (const descendant of descendants.keys()) {
      try {
        process.kill(descendant, 0);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') {
          descendants.delete(descendant);
        }
      }
    }
    return descendants.size;
  }

  /** The synchronous kill of the `exit` handler, which no event loop turn follows. */
  private killNow(child: ChildProcess, leadsGroup: boolean): void {
    const pid = child.pid;
    if (pid === undefined) {
      return;
    }
    if (isWindows()) {
      this.taskkill(child);
      return;
    }
    let descendants: number[] = [];
    try {
      descendants = this.refresh(pid, true, new Map());
    } catch (error) {
      this.warnUnreadable(pid, error);
    }
    this.signal(pid, leadsGroup, descendants, 'SIGKILL');
  }

  private warnUnreadable(pid: number, error: unknown): void {
    this.logger.warn(`child_process_table_unreadable: pid=${pid} error=${error instanceof Error ? error.message : String(error)}`);
  }

  private taskkill(child: ChildProcess): void {
    if (child.exitCode === null && child.signalCode === null) {
      execFile('taskkill', ['/T', '/F', '/PID', String(child.pid)], () => undefined);
    }
  }

  /** The leader (its group when it leads one) and then each descendant. */
  private signal(pid: number, leadsGroup: boolean, descendants: readonly number[], name: NodeJS.Signals): void {
    this.send(leadsGroup ? -pid : pid, name);
    for (const descendant of descendants) {
      this.send(descendant, name);
    }
  }

  private send(pid: number, name: NodeJS.Signals): void {
    try {
      process.kill(pid, name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') {
        this.logger.warn(`child_process_signal_failed: pid=${pid} signal=${name} error=${(error as Error).message}`);
      }
    }
  }

  /**
   * Updates the descendants from the process table: the ones that are gone (or a zombie, or now another process that
   * reuses the pid) drop out, the ones the live tree started since join, and the live ones are returned. The tree
   * grows from the root while it runs, and from the descendants already known once it closed, since they no longer
   * hang from the root.
   */
  private refresh(root: number, rootRunning: boolean, descendants: Descendants): number[] {
    const rows = parseProcessTable(execFileSync('ps', [...PROCESS_TABLE_ARGS], { encoding: 'utf8' }));
    const live = new Set<number>(rootRunning ? [root] : []);
    for (const row of rows) {
      if (!row.zombie && descendants.get(row.pid) === row.started) {
        live.add(row.pid);
      }
    }
    for (const pid of descendants.keys()) {
      if (!live.has(pid)) {
        descendants.delete(pid);
      }
    }
    for (let grew = true; grew;) {
      grew = false;
      for (const row of rows) {
        if (live.has(row.ppid) && !live.has(row.pid) && !row.zombie) {
          live.add(row.pid);
          descendants.set(row.pid, row.started);
          grew = true;
        }
      }
    }
    return [...descendants.keys()];
  }

  private async waitUntil(done: () => boolean, withinMs: number): Promise<boolean> {
    for (let waited = 0; waited < withinMs; waited += POLL_MS) {
      if (done()) {
        return true;
      }
      await new Promise(resolve => setTimeout(resolve, POLL_MS));
    }
    return done();
  }
}
