import { EventEmitter } from 'node:events';

import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';
import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';

import { GitProjectRepositoryAdapter } from './git-project-repository.adapter.js';


type Callback = (error: Error | null, stdout: string, stderr: string) => void;

const calls: string[][] = [];
let identity: Record<string, string>;
let failing: string | null;
let failureOutput: string;
let optionsOfCalls: unknown[] = [];
const child = new EventEmitter();

rs.mock('node:child_process', () => ({
  execFile: rs.fn((_file: string, args: string[], options: unknown, callback: Callback) => {
    calls.push(args);
    optionsOfCalls.push(options);
    const key = args[0] === 'config' && args[1] !== '--local' ? args[1] : null;
    if (args[0] === failing) {
      callback(new Error('exit 1'), '', failureOutput);
    } else if (key !== null) {
      callback(identity[key] ? null : new Error('exit 1'), identity[key] ? `${identity[key]}\n` : '', '');
    } else {
      callback(null, '', '');
    }
    return child;
  }),
}));

describe('GitProjectRepositoryAdapter', () => {
  const environment = new StubChildEnvironment({ ARC_PROBE: 'base' });
  const registry = new StubChildProcessRegistry();
  const adapter = new GitProjectRepositoryAdapter(environment, registry);

  beforeEach(() => {
    calls.length = 0;
    registry.registered.length = 0;
    optionsOfCalls = [];
    identity = {};
    failing = null;
    failureOutput = 'fatal: nope\n';
  });

  it('should start a repository on main and commit every file, with an identity of its own when git has none', async () => {
    await adapter.initialize('/workspaces/shop');

    expect(calls).toEqual([
      ['init', '--initial-branch=main'],
      ['config', 'user.name'],
      ['config', '--local', 'user.name', 'Agent Remote Control'],
      ['config', 'user.email'],
      ['config', '--local', 'user.email', 'agent-remote-control@localhost.invalid'],
      ['add', '--all'],
      ['-c', 'commit.gpgsign=false', 'commit', '--message', 'chore: create the project from a template'],
    ]);
  });

  it('should run git in the folder with the environment built for it', async () => {
    await adapter.initialize('/workspaces/shop');

    expect(optionsOfCalls[0]).toEqual({ cwd: '/workspaces/shop', env: { ARC_PROBE: 'base', PWD: '/workspaces/shop' } });
  });

  it('should register each git process, so a shutdown ends it', async () => {
    await adapter.initialize('/workspaces/shop');

    expect(registry.registered).toHaveLength(calls.length);
    expect(registry.registered[0]?.child).toBe(child);
  });

  it('should keep the identity git already has', async () => {
    identity = { 'user.name': 'Ada', 'user.email': 'ada@example.com' };

    await adapter.initialize('/workspaces/shop');

    expect(calls.filter(args => args.includes('--local'))).toEqual([]);
  });

  it('should fail with what git printed', async () => {
    failing = 'add';

    await expect(adapter.initialize('/workspaces/shop')).rejects.toThrow('git add failed: fatal: nope');
  });

  it('should fall back to the error message when git printed nothing', async () => {
    failing = 'init';
    failureOutput = '';

    await expect(adapter.initialize('/workspaces/shop')).rejects.toThrow('git init failed: exit 1');
  });
});
