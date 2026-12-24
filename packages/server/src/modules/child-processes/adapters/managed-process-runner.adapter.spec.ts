import type { StdioOptions } from 'node:child_process';

import { StubChildSpawner } from '../testing/stub-child-spawner.js';

import { ManagedProcessRunnerAdapter } from './managed-process-runner.adapter.js';


describe('ManagedProcessRunnerAdapter', () => {
  let spawner: StubChildSpawner;
  let runner: ManagedProcessRunnerAdapter;

  beforeEach(() => {
    spawner = new StubChildSpawner();
    runner = new ManagedProcessRunnerAdapter(spawner);
  });

  it('should start the child through the spawner with the options it was given', () => {
    const signal = AbortSignal.timeout(1000);
    const options = { cwd: '/work', stdio: ['pipe', 'pipe', 'pipe'] satisfies StdioOptions, env: { CUSTOM: '1' }, settings: ['STT_PROVIDER' as const], defaults: { DEFAULT: '2' }, signal, detached: true };

    const child = runner.spawn('agy', ['--version'], options);

    expect(spawner.spawned).toEqual([{ command: 'agy', args: ['--version'], options, child: spawner.last }]);
    expect(child).toBe(spawner.last);
  });

  describe('run', () => {
    it('should resolve with exitCode 0 and the combined output on success', async () => {
      const promise = runner.run('npm', ['i']);

      spawner.last.stdout.emit('data', Buffer.from('installed '));
      spawner.last.stderr.emit('data', Buffer.from('warn: deprecated'));
      spawner.last.emit('close', 0);

      await expect(promise).resolves.toEqual({ exitCode: 0, output: 'installed warn: deprecated' });
      expect(spawner.spawned[0]!.options).toEqual({ cwd: undefined, stdio: ['ignore', 'pipe', 'pipe'], signal: undefined });
    });

    it('should run the process in the given working directory and forward the abort signal', async () => {
      const signal = new AbortController().signal;
      const promise = runner.run('ls', [], { cwd: '/work', signal });

      spawner.last.emit('close', 0);
      await promise;

      expect(spawner.spawned[0]!.options).toMatchObject({ cwd: '/work', signal });
    });

    it('should write the input to the child and end its stdin', async () => {
      const promise = runner.run('claude', [], { input: 'request\n' });

      spawner.last.emit('close', 0);
      await promise;

      expect(spawner.spawned[0]!.options).toMatchObject({ stdio: ['pipe', 'pipe', 'pipe'] });
      expect(spawner.last.stdin.input).toBe('request\n');
    });

    it('should report a child that ends without reading its input by its exit code', async () => {
      const promise = runner.run('claude', [], { input: 'request\n' });

      spawner.last.stdin.emit('error', new Error('write EPIPE'));
      spawner.last.stderr.emit('data', Buffer.from('unknown option'));
      spawner.last.emit('close', 1);

      await expect(promise).resolves.toEqual({ exitCode: 1, output: 'unknown option' });
    });

    it('should resolve with a non-zero exitCode when the process fails', async () => {
      const promise = runner.run('npm', ['i']);

      spawner.last.stderr.emit('data', Buffer.from('EACCES'));
      spawner.last.emit('close', 1);

      await expect(promise).resolves.toEqual({ exitCode: 1, output: 'EACCES' });
    });

    it('should resolve with exitCode 1 when spawn emits an error', async () => {
      const promise = runner.run('npm', ['i']);

      spawner.last.emit('error', new Error('spawn npm ENOENT'));

      await expect(promise).resolves.toEqual({ exitCode: 1, output: 'spawn npm ENOENT' });
    });

    it('should report a process killed by a signal as a failure', async () => {
      const promise = runner.run('npm', []);

      spawner.last.emit('close', null);

      await expect(promise).resolves.toEqual({ exitCode: 1, output: '' });
    });

    it('should fall back to String(error) when the error has no message', async () => {
      const promise = runner.run('npm', ['i']);

      spawner.last.stdout.emit('data', Buffer.from('prefix:'));
      spawner.last.emit('error', new Error(''));

      await expect(promise).resolves.toEqual({ exitCode: 1, output: 'prefix:Error' });
    });
  });

  describe('runInteractive', () => {
    it('should spawn with inherited stdio and resolve the exit code', async () => {
      const promise = runner.runInteractive('node', ['script.js']);

      spawner.last.emit('close', 7);

      await expect(promise).resolves.toBe(7);
      expect(spawner.spawned[0]!.options).toEqual({ stdio: 'inherit' });
    });

    it('should resolve 1 when spawn emits an error', async () => {
      const promise = runner.runInteractive('node', ['script.js']);

      spawner.last.emit('error', new Error('spawn ENOENT'));

      await expect(promise).resolves.toBe(1);
    });

    it('should default a null close code to 0', async () => {
      const promise = runner.runInteractive('node', ['script.js']);

      spawner.last.emit('close', null);

      await expect(promise).resolves.toBe(0);
    });
  });
});
