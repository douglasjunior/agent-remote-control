import { EventEmitter } from 'node:events';

import { StubChildEnvironment } from '../testing/stub-child-environment.js';
import { StubChildProcessRegistry } from '../testing/stub-child-process-registry.js';

import { ChildSpawnerService } from './child-spawner.service.js';


rs.mock('node:child_process', () => ({ spawn: rs.fn(() => new EventEmitter()) }));
rs.mock('cross-spawn', () => ({ spawn: rs.fn(() => new EventEmitter()) }));

const { spawn } = await import('node:child_process');
const { spawn: crossSpawn } = await import('cross-spawn');
const spawnMock = rs.mocked(spawn);
const crossSpawnMock = rs.mocked(crossSpawn);
const originalPlatform = process.platform;

describe('ChildSpawnerService', () => {
  const registry = new StubChildProcessRegistry();
  const spawner = new ChildSpawnerService(new StubChildEnvironment(), registry);

  beforeEach(() => {
    registry.registered.length = 0;
  });

  afterEach(() => {
    spawnMock.mockClear();
    crossSpawnMock.mockClear();
    Object.defineProperty(process, 'platform', { value: originalPlatform });
  });

  it('should start the child with the environment built for it, the given variables over the base', () => {
    const environment = new StubChildEnvironment({ BASE: '1' });
    const signal = AbortSignal.timeout(1000);

    new ChildSpawnerService(environment, registry).spawn('claude', ['-p'], {
      cwd: '/work',
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { CUSTOM: '2' },
      settings: ['CODEX_CONFIG'],
      defaults: { DEFAULT: '3' },
      signal,
    });

    expect(environment.requests).toEqual([{ cwd: '/work', settings: ['CODEX_CONFIG'], defaults: { DEFAULT: '3' }, variables: { CUSTOM: '2' } }]);
    expect(spawnMock).toHaveBeenCalledWith('claude', ['-p'], expect.objectContaining({
      cwd: '/work',
      stdio: ['pipe', 'pipe', 'pipe'],
      signal,
      env: { DEFAULT: '3', BASE: '1', PWD: '/work', CUSTOM: '2' },
    }));
  });

  it('should run a command line through the shell, with a time limit, when asked', () => {
    spawner.spawn('pnpm install', [], { shell: true, timeout: 600_000 });

    expect(spawnMock).toHaveBeenCalledWith('pnpm install', [], expect.objectContaining({ shell: true, timeout: 600_000 }));
  });

  it('should start each child as the leader of its process group and register it as such', () => {
    spawner.spawn('claude', []);
    spawner.spawn('claude', [], { stdio: ['pipe', 'pipe', 'pipe'] });

    expect(spawnMock).toHaveBeenCalledWith('claude', [], expect.objectContaining({ detached: true }));
    expect(registry.registered.map(({ registration }) => registration)).toEqual([{ leadsGroup: true }, { leadsGroup: true }]);
    expect(registry.registered.map(({ child }) => child)).toEqual(spawnMock.mock.results.map(result => result.value));
  });

  it('should keep a child that reads the terminal in the foreground process group', () => {
    spawner.spawn('claude', ['login'], { stdio: 'inherit' });
    spawner.spawn('claude', ['login'], { stdio: ['inherit', 'pipe', 'pipe'] });

    expect(spawnMock.mock.calls.map(call => call[2])).not.toContainEqual(expect.objectContaining({ detached: true }));
    expect(registry.registered.map(({ registration }) => registration)).toEqual([{ leadsGroup: false }, { leadsGroup: false }]);
  });

  it('should honor the detached option over the stdio rule', () => {
    spawner.spawn('claude', [], { stdio: 'inherit', detached: true });
    spawner.spawn('claude', [], { detached: false });

    expect(registry.registered.map(({ registration }) => registration)).toEqual([{ leadsGroup: true }, { leadsGroup: false }]);
  });

  describe('on Windows', () => {
    beforeEach(() => {
      Object.defineProperty(process, 'platform', { value: 'win32' });
    });

    it('should spawn a .cmd shim through cross-spawn with its arguments untouched', () => {
      const command = 'C:\\Users\\Ana Souza\\AppData\\Roaming\\npm\\codex.cmd';
      const args = ['--config', 'name="Ana & Co"', 'C:\\My Projects\\app'];

      spawner.spawn(command, args, { cwd: 'C:\\work' });

      expect(crossSpawnMock).toHaveBeenCalledWith(command, args, expect.objectContaining({ cwd: 'C:\\work' }));
      expect(spawnMock).not.toHaveBeenCalled();
    });

    it('should lead no process group, even when asked to', () => {
      spawner.spawn('claude.cmd', [], { detached: true });

      expect(crossSpawnMock.mock.calls[0]![2]).not.toHaveProperty('detached');
      expect(registry.registered.map(({ registration }) => registration)).toEqual([{ leadsGroup: false }]);
    });
  });
});
