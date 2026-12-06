import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';
import { EventEmitter } from 'node:events';

import { NodeProcessRunnerAdapter } from './node-process-runner.adapter.js';


type ChildProcessLike = EventEmitter & {
  stdout: EventEmitter;
  stderr: EventEmitter;
};

let spawnedProcs: ChildProcessLike[] = [];

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => {
    const proc = new EventEmitter() as ChildProcessLike;
    proc.stdout = new EventEmitter();
    proc.stderr = new EventEmitter();
    spawnedProcs.push(proc);
    return proc;
  }),
}));

rs.mock('cross-spawn', () => ({
  spawn: rs.fn(() => {
    const proc = new EventEmitter() as ChildProcessLike;
    proc.stdout = new EventEmitter();
    proc.stderr = new EventEmitter();
    spawnedProcs.push(proc);
    return proc;
  }),
}));

const { spawn } = await import('node:child_process');
const { spawn: crossSpawn } = await import('cross-spawn');
const spawnMock = rs.mocked(spawn);
const crossSpawnMock = rs.mocked(crossSpawn);
const originalPlatform = process.platform;

describe('NodeProcessRunnerAdapter', () => {
  beforeEach(() => {
    spawnedProcs = [];
    spawnMock.mockClear();
    crossSpawnMock.mockClear();
  });

  afterEach(() => {
    rs.restoreAllMocks();
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });

  describe('on Windows', () => {
    beforeEach(() => {
      Object.defineProperty(process, 'platform', { value: 'win32' });
    });

    it('should spawn a .cmd shim through cross-spawn with its arguments untouched', () => {
      const adapter = new NodeProcessRunnerAdapter();
      const command = 'C:\\Users\\Ana Souza\\AppData\\Roaming\\npm\\codex.cmd';
      const args = ['--config', 'name="Ana & Co"', 'C:\\My Projects\\app'];

      adapter.spawn(command, args, { cwd: 'C:\\work', stdio: ['pipe', 'pipe', 'pipe'] });

      expect(crossSpawnMock).toHaveBeenCalledWith(command, args, expect.objectContaining({ cwd: 'C:\\work' }));
      expect(spawnMock).not.toHaveBeenCalled();
    });

    it('should run a command through cross-spawn too', async () => {
      const promise = new NodeProcessRunnerAdapter().run('claude.cmd', ['-p', '/usage']);

      spawnedProcs[0].emit('close', 0);
      await promise;

      expect(crossSpawnMock).toHaveBeenCalledWith('claude.cmd', ['-p', '/usage'], expect.anything());
    });
  });

  it('should spawn plainly outside Windows', () => {
    Object.defineProperty(process, 'platform', { value: 'linux' });

    new NodeProcessRunnerAdapter().spawn('claude', ['-p']);

    expect(spawnMock).toHaveBeenCalledTimes(1);
    expect(crossSpawnMock).not.toHaveBeenCalled();
  });

  describe('spawn', () => {
    it('should delegate to spawn passing through cwd, stdio, env and signal', () => {
      const adapter = new NodeProcessRunnerAdapter();
      const signal = AbortSignal.timeout(1000);
      const env = { CUSTOM: '1' } as NodeJS.ProcessEnv;

      adapter.spawn('agy', ['--version'], {
        cwd: '/test/cwd',
        stdio: ['pipe', 'pipe', 'pipe'],
        env,
        signal,
      });

      expect(spawnMock).toHaveBeenCalledWith('agy', ['--version'], {
        cwd: '/test/cwd',
        stdio: ['pipe', 'pipe', 'pipe'],
        env,
        signal,
      });
    });

    it('should start the child as a process group leader when asked, outside Windows', () => {
      new NodeProcessRunnerAdapter().spawn('claude', [], { detached: true });

      expect(spawnMock).toHaveBeenCalledWith('claude', [], expect.objectContaining({ detached: true }));
    });

    it('should not detach on Windows, where the child has no process group to lead', () => {
      Object.defineProperty(process, 'platform', { value: 'win32' });

      new NodeProcessRunnerAdapter().spawn('claude.cmd', [], { detached: true });

      expect(crossSpawnMock.mock.calls[0]![2]).not.toHaveProperty('detached');
    });

    it('should tolerate omitted options', () => {
      const adapter = new NodeProcessRunnerAdapter();

      adapter.spawn('git', ['status']);

      expect(spawnMock).toHaveBeenCalledWith('git', ['status'], {
        cwd: undefined,
        stdio: undefined,
        env: undefined,
        signal: undefined,
      });
    });
  });

  describe('run', () => {
    it('should resolve with exitCode 0 and the combined output on success', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.run('npm', ['i']);

      const proc = spawnedProcs[0];
      proc.stdout.emit('data', Buffer.from('installed '));
      proc.stderr.emit('data', Buffer.from('warn: deprecated'));
      proc.emit('close', 0);

      await expect(promise).resolves.toEqual({
        exitCode: 0,
        output: 'installed warn: deprecated',
      });
      expect(spawnMock).toHaveBeenCalledWith('npm', ['i'], {
        cwd: undefined,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: undefined,
        signal: undefined,
      });
    });

    it('should run the process in the given working directory', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.run('ls', [], { cwd: '/work' });

      spawnedProcs[0].emit('close', 0);
      await promise;

      expect(spawnMock).toHaveBeenCalledWith('ls', [], expect.objectContaining({ cwd: '/work' }));
    });

    it('should forward the abort signal to the spawned process', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const signal = new AbortController().signal;
      const promise = adapter.run('npm', ['i'], { signal });

      spawnedProcs[0].emit('close', 0);
      await promise;

      expect(spawnMock).toHaveBeenCalledWith('npm', ['i'], expect.objectContaining({ signal }));
    });

    it('should resolve with a non-zero exitCode when the process fails', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.run('npm', ['i']);

      const proc = spawnedProcs[0];
      proc.stderr.emit('data', Buffer.from('EACCES'));
      proc.emit('close', 1);

      await expect(promise).resolves.toEqual({ exitCode: 1, output: 'EACCES' });
    });

    it('should resolve with exitCode 1 when spawn emits an error', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.run('npm', ['i']);

      const proc = spawnedProcs[0];
      proc.emit('error', new Error('spawn npm ENOENT'));

      await expect(promise).resolves.toEqual({
        exitCode: 1,
        output: 'spawn npm ENOENT',
      });
    });

    it('should report a process killed by a signal as a failure', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.run('npm', []);

      spawnedProcs[0].emit('close', null);

      await expect(promise).resolves.toEqual({ exitCode: 1, output: '' });
    });

    it('should fall back to String(error) when the error has no message', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.run('npm', ['i']);

      const proc = spawnedProcs[0];
      proc.stdout.emit('data', Buffer.from('prefix:'));
      proc.emit('error', new Error(''));

      await expect(promise).resolves.toEqual({
        exitCode: 1,
        output: 'prefix:Error',
      });
    });
  });

  describe('runInteractive', () => {
    it('should spawn with inherited stdio and resolve the exit code', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.runInteractive('node', ['script.js']);

      spawnedProcs[0].emit('close', 0);

      await expect(promise).resolves.toBe(0);
      expect(spawnMock).toHaveBeenCalledWith('node', ['script.js'], {
        stdio: 'inherit',
        env: undefined,
        signal: undefined,
      });
    });

    it('should resolve the non-zero close code', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.runInteractive('node', ['script.js']);

      spawnedProcs[0].emit('close', 7);

      await expect(promise).resolves.toBe(7);
    });

    it('should resolve 1 when spawn emits an error', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.runInteractive('node', ['script.js']);

      spawnedProcs[0].emit('error', new Error('spawn ENOENT'));

      await expect(promise).resolves.toBe(1);
    });

    it('should default a null close code to 0', async () => {
      const adapter = new NodeProcessRunnerAdapter();
      const promise = adapter.runInteractive('node', ['script.js']);

      spawnedProcs[0].emit('close', null);

      await expect(promise).resolves.toBe(0);
    });
  });
});
