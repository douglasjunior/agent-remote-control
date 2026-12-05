import { EventEmitter } from 'node:events';

import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';
import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';

import { ManagedProcessRunnerAdapter } from './managed-process-runner.adapter.js';


type ChildProcessLike = EventEmitter & { stdout: EventEmitter; stderr: EventEmitter };

rs.mock('node:child_process', () => ({
  spawn: rs.fn(() => Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() }) as ChildProcessLike),
}));

rs.mock('cross-spawn', () => ({
  spawn: rs.fn(() => Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() }) as ChildProcessLike),
}));

const { spawn } = await import('node:child_process');
const spawnMock = rs.mocked(spawn);

describe('ManagedProcessRunnerAdapter', () => {
  const registry = new StubChildProcessRegistry();

  beforeEach(() => {
    registry.registered.length = 0;
  });

  afterEach(() => {
    spawnMock.mockClear();
  });

  it('should start the child with the environment built for it, the given variables over the base', () => {
    const environment = new StubChildEnvironment({ BASE: '1' });

    new ManagedProcessRunnerAdapter(environment, registry).spawn('claude', ['-p'], {
      cwd: '/work',
      env: { CUSTOM: '2' },
      settings: ['CODEX_CONFIG'],
      defaults: { DEFAULT: '3' },
    });

    expect(environment.requests).toEqual([{ cwd: '/work', settings: ['CODEX_CONFIG'], defaults: { DEFAULT: '3' }, variables: { CUSTOM: '2' } }]);
    expect(spawnMock).toHaveBeenCalledWith('claude', ['-p'], expect.objectContaining({ cwd: '/work', env: { DEFAULT: '3', BASE: '1', PWD: '/work', CUSTOM: '2' } }));
  });

  it('should register every child, the ones run and runInteractive start included, so a shutdown ends them', async () => {
    const runner = new ManagedProcessRunnerAdapter(new StubChildEnvironment(), registry);

    const spawned = runner.spawn('claude', []);
    const run = runner.run('claude', ['--version']);
    const interactive = runner.runInteractive('claude', ['login']);
    for (const result of spawnMock.mock.results.slice(1)) {
      (result.value as ChildProcessLike).emit('close', 0);
    }
    await Promise.all([run, interactive]);

    expect(registry.registered.map(({ child }) => child)).toEqual(spawnMock.mock.results.map(result => result.value));
    expect(registry.registered[0]?.child).toBe(spawned);
  });

  it('should start each child as the leader of its process group and register it as such', () => {
    const runner = new ManagedProcessRunnerAdapter(new StubChildEnvironment(), registry);

    runner.spawn('claude', []);
    runner.spawn('claude', [], { stdio: ['pipe', 'pipe', 'pipe'] });

    expect(spawnMock).toHaveBeenCalledWith('claude', [], expect.objectContaining({ detached: true }));
    expect(registry.registered.map(({ registration }) => registration)).toEqual([{ leadsGroup: true }, { leadsGroup: true }]);
  });

  it('should keep a child that reads the terminal in the foreground process group', () => {
    const runner = new ManagedProcessRunnerAdapter(new StubChildEnvironment(), registry);

    runner.spawn('claude', ['login'], { stdio: 'inherit' });
    runner.spawn('claude', ['login'], { stdio: ['inherit', 'pipe', 'pipe'] });

    expect(spawnMock.mock.calls.map(call => (call[2] as { detached?: boolean }).detached)).toEqual([undefined, undefined]);
    expect(registry.registered.map(({ registration }) => registration)).toEqual([{ leadsGroup: false }, { leadsGroup: false }]);
  });

  it('should honor the detached option over the stdio rule', () => {
    new ManagedProcessRunnerAdapter(new StubChildEnvironment(), registry).spawn('claude', [], { stdio: 'inherit', detached: true });

    expect(spawnMock).toHaveBeenCalledWith('claude', [], expect.objectContaining({ detached: true }));
  });

  it('should not lead a group on Windows', () => {
    const original = process.platform;
    Object.defineProperty(process, 'platform', { value: 'win32' });
    try {
      new ManagedProcessRunnerAdapter(new StubChildEnvironment(), registry).spawn('claude', []);
    } finally {
      Object.defineProperty(process, 'platform', { value: original });
    }

    expect(registry.registered.map(({ registration }) => registration)).toEqual([{ leadsGroup: false }]);
  });

  it('should give a probe started with run the same managed environment', async () => {
    const environment = new StubChildEnvironment({ BASE: '1' });
    const run = new ManagedProcessRunnerAdapter(environment, registry).run('claude', ['--version']);
    const child = spawnMock.mock.results[0]!.value as ChildProcessLike;
    child.emit('close', 0);

    await expect(run).resolves.toEqual({ exitCode: 0, output: '' });
    expect(spawnMock).toHaveBeenCalledWith('claude', ['--version'], expect.objectContaining({ env: { BASE: '1' } }));
  });
});
