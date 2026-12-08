import { Logger } from '@nestjs/common';
import type { ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';

import { ChildProcessRegistryService } from './child-process-registry.service.js';


type FakeChild = EventEmitter & { pid: number | undefined; exitCode: number | null; signalCode: string | null };

let processTable: string | Error;
const taskkills: string[][] = [];

rs.mock('node:child_process', () => ({
  execFileSync: rs.fn(() => {
    if (processTable instanceof Error) {
      throw processTable;
    }
    return processTable;
  }),
  execFile: rs.fn((_file: string, args: string[], callback: () => void) => {
    taskkills.push(args);
    callback();
  }),
}));

const originalPlatform = process.platform;
const STARTED = 'Tue Dec 1 10:00:00 2026';

const row = (pid: number, ppid: number, options: { stat?: string; started?: string } = {}) =>
  ` ${pid} ${ppid} ${options.stat ?? 'S'} ${options.started ?? STARTED}`;
const table = (...rows: string[]) => rows.join('\n');

/** Signal 0 as the kernel answers it: a pid of the process table exists, a zombie included. */
const probe = (pid: number): true => {
  const listed = typeof processTable === 'string' && processTable.split('\n').some(line => line.trim().split(/\s+/)[0] === String(pid));
  if (!listed) {
    throw Object.assign(new Error('kill ESRCH'), { code: 'ESRCH' });
  }
  return true;
};

describe('ChildProcessRegistryService', () => {
  let registry: ChildProcessRegistryService;
  let signals: { pid: number; signal: string }[];
  let warn: ReturnType<typeof rs.spyOn>;

  const fakeChild = (pid: number | null = 4321): FakeChild =>
    Object.assign(new EventEmitter(), { pid: pid ?? undefined, exitCode: null, signalCode: null });
  const asChild = (child: FakeChild) => child as unknown as ChildProcess;
  /** Lets the termination poll once more. */
  const poll = () => rs.advanceTimersByTimeAsync(100);

  beforeEach(() => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    registry = new ChildProcessRegistryService();
    processTable = '';
    taskkills.length = 0;
    signals = [];
    warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rs.spyOn(process, 'kill').mockImplementation(((pid: number, signal: string | number) => {
      if (signal === 0) {
        return probe(pid);
      }
      signals.push({ pid, signal: signal as string });
      return true;
    }) as typeof process.kill);
  });

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });

  describe('terminate', () => {
    it('should signal the group of a group leader, then resolve once it closed', async () => {
      const child = fakeChild();
      registry.register(asChild(child), { leadsGroup: true });

      const ended = registry.terminate(asChild(child));
      expect(signals).toEqual([{ pid: -4321, signal: 'SIGTERM' }]);
      child.emit('close', null);
      await poll();

      await expect(ended).resolves.toBeUndefined();
      expect(signals).toHaveLength(1);
    });

    it('should signal the pid of a child that leads no group and every descendant, not the others', async () => {
      processTable = table(row(4321, 100), row(4322, 4321), row(4330, 4322), row(4331, 4330), row(9000, 100), 'garbage');
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      processTable = '';
      child.emit('close', null);
      await poll();
      await ended;

      expect(signals).toEqual([
        { pid: 4321, signal: 'SIGTERM' },
        { pid: 4322, signal: 'SIGTERM' },
        { pid: 4330, signal: 'SIGTERM' },
        { pid: 4331, signal: 'SIGTERM' },
      ]);
    });

    it('should wait for the descendants to be gone after the child closed', async () => {
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child), { leadsGroup: true });
      let settled = false;

      const ended = registry.terminate(asChild(child)).then(() => void (settled = true));
      processTable = table(row(4330, 1));
      child.emit('close', null);
      await poll();
      expect(settled).toBe(false);
      processTable = '';
      await poll();
      await ended;

      expect(signals).toEqual([{ pid: -4321, signal: 'SIGTERM' }, { pid: 4330, signal: 'SIGTERM' }]);
    });

    it('should kill the descendants that ignored the first signal once the grace period passed, those it did not see before included', async () => {
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child), { leadsGroup: true });

      const ended = registry.terminate(asChild(child));
      processTable = table(row(4330, 1), row(4340, 4330));
      child.emit('close', null);
      await rs.advanceTimersByTimeAsync(3_000);
      expect(signals).toEqual([
        { pid: -4321, signal: 'SIGTERM' },
        { pid: 4330, signal: 'SIGTERM' },
        { pid: -4321, signal: 'SIGKILL' },
        { pid: 4330, signal: 'SIGKILL' },
        { pid: 4340, signal: 'SIGKILL' },
      ]);
      processTable = '';
      await poll();

      await expect(ended).resolves.toBeUndefined();
      expect(warn).not.toHaveBeenCalled();
    });

    it('should kill a child that ignored the first signal even though it never closed', async () => {
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      await rs.advanceTimersByTimeAsync(3_000);
      expect(signals).toEqual([{ pid: 4321, signal: 'SIGTERM' }, { pid: 4321, signal: 'SIGKILL' }]);
      child.emit('close', null);
      await poll();

      await expect(ended).resolves.toBeUndefined();
    });

    it('should not signal a pid that another process took over, nor wait for it', async () => {
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child), { leadsGroup: true });

      const ended = registry.terminate(asChild(child));
      processTable = table(row(4330, 1, { started: 'Wed Dec 2 09:00:00 2026' }));
      child.emit('close', null);
      await rs.advanceTimersByTimeAsync(1_000);
      await ended;

      expect(signals).toEqual([{ pid: -4321, signal: 'SIGTERM' }, { pid: 4330, signal: 'SIGTERM' }]);
    });

    it('should not wait for a descendant that is a zombie', async () => {
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      processTable = table(row(4330, 1, { stat: 'Z' }));
      child.emit('close', null);
      await rs.advanceTimersByTimeAsync(1_000);
      await ended;

      expect(signals).toEqual([{ pid: 4321, signal: 'SIGTERM' }, { pid: 4330, signal: 'SIGTERM' }]);
    });

    it('should log a process table it cannot read once, and end the child alone', async () => {
      processTable = new Error('ps not found');
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      child.emit('close', null);
      await poll();
      await ended;

      expect(signals).toEqual([{ pid: 4321, signal: 'SIGTERM' }]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith('child_process_table_unreadable: pid=4321 error=ps not found');
    });

    it('should keep the descendants it saw when the process table fails later, and log a value that is not an error', async () => {
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      processTable = table(row(4330, 1));
      rs.mocked((await import('node:child_process')).execFileSync).mockImplementationOnce(() => {
        throw 'denied';
      });
      child.emit('close', null);
      await rs.advanceTimersByTimeAsync(3_000);
      await rs.advanceTimersByTimeAsync(3_000);
      await ended;

      expect(warn).toHaveBeenCalledWith('child_process_table_unreadable: pid=4321 error=denied');
      expect(signals).toContainEqual({ pid: 4330, signal: 'SIGKILL' });
    });

    it('should give up waiting for a tree that survives the kill, and say so', async () => {
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      processTable = table(row(4321, 100), row(4330, 4321));
      await rs.advanceTimersByTimeAsync(6_000);

      await expect(ended).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledWith('child_process_survived_kill: pid=4321 descendants=4330');
    });

    it('should read the process table once a second at most while it waits', async () => {
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child));
      const { execFileSync } = await import('node:child_process');

      const ended = registry.terminate(asChild(child));
      child.emit('close', null);
      rs.mocked(execFileSync).mockClear();
      await rs.advanceTimersByTimeAsync(3_000);

      expect(rs.mocked(execFileSync).mock.calls.length).toBeLessThanOrEqual(4);
      processTable = '';
      await rs.advanceTimersByTimeAsync(3_000);
      await ended;
    });

    it('should ignore a process that is already gone and log any other failure to signal', async () => {
      rs.mocked(process.kill).mockImplementation(((pid: number, signal: string | number) => {
        if (signal === 0) {
          return probe(pid);
        }
        throw Object.assign(new Error('nope'), { code: pid === 4321 ? 'ESRCH' : 'EPERM' });
      }) as typeof process.kill);
      processTable = table(row(4321, 100), row(4330, 4321));
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      processTable = '';
      child.emit('close', null);
      await poll();
      await ended;

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith('child_process_signal_failed: pid=4330 signal=SIGTERM error=nope');
    });

    it('should resolve at once for a child that is not registered, already closed or never started', async () => {
      const closed = fakeChild();
      registry.register(asChild(closed));
      closed.emit('close', 0);
      const failed = fakeChild(null);
      registry.register(asChild(failed));

      await expect(registry.terminate(asChild(fakeChild()))).resolves.toBeUndefined();
      await expect(registry.terminate(asChild(closed))).resolves.toBeUndefined();
      await expect(registry.terminate(asChild(failed))).resolves.toBeUndefined();
      expect(signals).toEqual([]);
    });

    it('should stop tracking a child that failed to start, and keep one with a pid that reports an error', async () => {
      const failed = fakeChild(null);
      registry.register(asChild(failed));
      failed.emit('error', new Error('spawn ENOENT'));
      const running = fakeChild();
      registry.register(asChild(running));
      running.emit('error', new Error('kill EPERM'));

      const ended = registry.terminate(asChild(running));
      expect(signals).toHaveLength(1);
      running.emit('close', null);
      await poll();
      await ended;

      await expect(registry.terminate(asChild(failed))).resolves.toBeUndefined();
    });

    it('should end the tree with taskkill on Windows while the child is alive, and wait for its close', async () => {
      Object.defineProperty(process, 'platform', { value: 'win32' });
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      child.emit('close', null);
      await poll();
      await ended;

      expect(taskkills).toEqual([['/T', '/F', '/PID', '4321']]);
      expect(signals).toEqual([]);
    });

    it('should give up waiting on Windows for a child that never closes, and not run taskkill for one that exited', async () => {
      Object.defineProperty(process, 'platform', { value: 'win32' });
      const exited = fakeChild();
      exited.exitCode = 1;
      const crashed = fakeChild(4400);
      crashed.signalCode = 'SIGKILL';
      for (const child of [exited, crashed]) {
        registry.register(asChild(child));
      }

      const ended = Promise.all([exited, crashed].map(child => registry.terminate(asChild(child))));
      await rs.advanceTimersByTimeAsync(6_000);
      await ended;

      expect(taskkills).toEqual([]);
    });
  });

  describe('shutdown', () => {
    it('should end every child still running and let each one close', async () => {
      const first = fakeChild(4321);
      const second = fakeChild(5000);
      registry.register(asChild(first), { leadsGroup: true });
      registry.register(asChild(second));

      const shutdown = registry.onApplicationShutdown();
      first.emit('close', null);
      second.emit('close', null);
      await poll();
      await shutdown;

      expect(signals).toEqual([
        { pid: -4321, signal: 'SIGTERM' },
        { pid: 5000, signal: 'SIGTERM' },
      ]);
    });

    it('should log how many children it stops, and nothing when none is running', async () => {
      const log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      await registry.onApplicationShutdown();
      expect(log).not.toHaveBeenCalled();

      const child = fakeChild();
      registry.register(asChild(child));
      const shutdown = registry.onApplicationShutdown();
      child.emit('close', null);
      await poll();
      await shutdown;

      expect(log).toHaveBeenCalledWith('child_processes_stopping: count=1');
    });
  });

  describe('exit of the process', () => {
    it('should keep the exit backstop until the termination is done, then drop it', async () => {
      const once = rs.spyOn(process, 'once');
      const off = rs.spyOn(process, 'off');
      const child = fakeChild();
      registry.register(asChild(child), { leadsGroup: true });
      registry.onModuleInit();
      const onExit = once.mock.calls.find(([event]) => event === 'exit')?.[1] as () => void;

      const shutdown = registry.onApplicationShutdown();
      await poll();
      expect(off).not.toHaveBeenCalledWith('exit', onExit);
      onExit();
      expect(signals).toContainEqual({ pid: -4321, signal: 'SIGKILL' });
      child.emit('close', null);
      await poll();
      await shutdown;

      expect(off).toHaveBeenCalledWith('exit', onExit);
      process.off('exit', onExit);
    });

    it('should kill every child still running with its descendants when the server exits without shutting down', () => {
      const once = rs.spyOn(process, 'once');
      processTable = table(row(4321, 100), row(4330, 4321));
      registry.register(asChild(fakeChild()), { leadsGroup: true });
      registry.register(asChild(fakeChild(null)));

      registry.onModuleInit();
      const onExit = once.mock.calls.find(([event]) => event === 'exit')?.[1] as () => void;
      onExit();
      process.off('exit', onExit);

      expect(signals).toEqual([{ pid: -4321, signal: 'SIGKILL' }, { pid: 4330, signal: 'SIGKILL' }]);
    });

    it('should kill the child alone when the process table cannot be read, and use taskkill on Windows', () => {
      const once = rs.spyOn(process, 'once');
      processTable = new Error('ps not found');
      registry.register(asChild(fakeChild()));
      registry.onModuleInit();
      const onExit = once.mock.calls.find(([event]) => event === 'exit')?.[1] as () => void;

      onExit();
      expect(signals).toEqual([{ pid: 4321, signal: 'SIGKILL' }]);
      expect(warn).toHaveBeenCalledWith('child_process_table_unreadable: pid=4321 error=ps not found');

      Object.defineProperty(process, 'platform', { value: 'win32' });
      onExit();
      process.off('exit', onExit);

      expect(taskkills).toEqual([['/T', '/F', '/PID', '4321']]);
    });
  });
});
