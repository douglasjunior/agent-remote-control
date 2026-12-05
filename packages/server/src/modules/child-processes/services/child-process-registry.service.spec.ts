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

describe('ChildProcessRegistryService', () => {
  let registry: ChildProcessRegistryService;
  let signals: { pid: number; signal: string }[];

  const fakeChild = (pid: number | null = 4321): FakeChild =>
    Object.assign(new EventEmitter(), { pid: pid ?? undefined, exitCode: null, signalCode: null });
  const asChild = (child: FakeChild) => child as unknown as ChildProcess;

  beforeEach(() => {
    registry = new ChildProcessRegistryService();
    processTable = '';
    taskkills.length = 0;
    signals = [];
    rs.spyOn(process, 'kill').mockImplementation(((pid: number, signal: string) => {
      signals.push({ pid, signal });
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

      await expect(ended).resolves.toBeUndefined();
    });

    it('should signal the pid of a child that leads no group, and every descendant, not the others', async () => {
      processTable = [' 4321  100', ' 4322 4321', ' 4330 4322', ' 4331 4330', ' 9000  100', 'garbage'].join('\n');
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      child.emit('close', null);
      await ended;

      expect(signals).toEqual([
        { pid: 4321, signal: 'SIGTERM' },
        { pid: 4322, signal: 'SIGTERM' },
        { pid: 4330, signal: 'SIGTERM' },
        { pid: 4331, signal: 'SIGTERM' },
      ]);
    });

    it('should signal the child alone when the process table cannot be read, and skip a process already gone', async () => {
      processTable = new Error('ps not found');
      rs.mocked(process.kill).mockImplementation((() => {
        throw new Error('ESRCH');
      }) as typeof process.kill);
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      child.emit('close', null);

      await expect(ended).resolves.toBeUndefined();
    });

    it('should kill what is left, descendants it did not see before included, when the child ignores the first signal', async () => {
      rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      processTable = ' 4321 100\n 4330 4321';
      const child = fakeChild();
      registry.register(asChild(child), { leadsGroup: true });

      const ended = registry.terminate(asChild(child));
      processTable = ' 4321 100\n 4330 4321\n 4340 4330';
      await rs.advanceTimersByTimeAsync(3_000);
      child.emit('close', null);
      await ended;

      expect(signals).toEqual([
        { pid: -4321, signal: 'SIGTERM' },
        { pid: 4330, signal: 'SIGTERM' },
        { pid: -4321, signal: 'SIGKILL' },
        { pid: 4330, signal: 'SIGKILL' },
        { pid: 4340, signal: 'SIGKILL' },
      ]);
    });

    it('should give up waiting for a child that never closes once the kill had its time', async () => {
      rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      await rs.advanceTimersByTimeAsync(6_000);

      await expect(ended).resolves.toBeUndefined();
    });

    it('should resolve at once for a child that is not registered, or already closed', async () => {
      const closed = fakeChild();
      registry.register(asChild(closed));
      closed.emit('close', 0);

      await expect(registry.terminate(asChild(fakeChild()))).resolves.toBeUndefined();
      await expect(registry.terminate(asChild(closed))).resolves.toBeUndefined();
      expect(signals).toEqual([]);
    });

    it('should signal nothing for a child that has no pid, and stop tracking one that failed to start', async () => {
      rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const child = fakeChild(null);
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      child.emit('error', new Error('spawn ENOENT'));
      await rs.advanceTimersByTimeAsync(6_000);
      await ended;

      expect(signals).toEqual([]);
      await expect(registry.terminate(asChild(child))).resolves.toBeUndefined();
    });

    it('should keep tracking a child with a pid that reports an error', async () => {
      const child = fakeChild();
      registry.register(asChild(child));
      child.emit('error', new Error('kill EPERM'));

      const ended = registry.terminate(asChild(child));
      expect(signals).toHaveLength(1);
      child.emit('close', null);
      await ended;
    });

    it('should end the tree with taskkill on Windows while the child is alive', async () => {
      Object.defineProperty(process, 'platform', { value: 'win32' });
      const child = fakeChild();
      registry.register(asChild(child));

      const ended = registry.terminate(asChild(child));
      child.emit('close', null);
      await ended;

      expect(taskkills).toEqual([['/T', '/F', '/PID', '4321']]);
      expect(signals).toEqual([]);
    });

    it('should not run taskkill for a child that already exited, or one without a pid', async () => {
      Object.defineProperty(process, 'platform', { value: 'win32' });
      rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const exited = fakeChild();
      exited.exitCode = 1;
      const crashed = fakeChild();
      crashed.signalCode = 'SIGKILL';
      const none = fakeChild(null);
      for (const child of [exited, crashed, none]) {
        registry.register(asChild(child));
      }

      const ended = Promise.all([exited, crashed, none].map(child => registry.terminate(asChild(child))));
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
      await shutdown;

      expect(log).toHaveBeenCalledWith('child_processes_stopping: count=1');
    });
  });

  describe('exit of the process', () => {
    it('should kill every child still running when the server exits without shutting down, and stop listening after a shutdown', async () => {
      const once = rs.spyOn(process, 'once');
      const off = rs.spyOn(process, 'off');
      const child = fakeChild();
      registry.register(asChild(child), { leadsGroup: true });

      registry.onModuleInit();
      const onExit = once.mock.calls.find(([event]) => event === 'exit')?.[1] as () => void;
      onExit();

      expect(signals).toEqual([{ pid: -4321, signal: 'SIGKILL' }]);
      const shutdown = registry.onApplicationShutdown();
      child.emit('close', null);
      await shutdown;
      expect(off).toHaveBeenCalledWith('exit', onExit);
      process.off('exit', onExit);
    });
  });
});
