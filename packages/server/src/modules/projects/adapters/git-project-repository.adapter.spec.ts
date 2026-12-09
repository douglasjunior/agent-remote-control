import type { ChildProcess } from 'node:child_process';

import type { ChildSpawnOptions } from '../../child-processes/ports/child-spawner.port.js';
import { StubChildSpawner } from '../../child-processes/testing/stub-child-spawner.js';

import { GitProjectRepositoryAdapter } from './git-project-repository.adapter.js';


type Answer = { readonly code: number; readonly stdout?: string; readonly stderr?: string } | { readonly error: Error };

/** The stub spawner whose git answers each command as `answer` says, once the adapter listens. */
class ScriptedGitSpawner extends StubChildSpawner {
  answer: (args: readonly string[]) => Answer = () => ({ code: 0 });

  override spawn(command: string, args: readonly string[], options?: ChildSpawnOptions): ChildProcess {
    const process = super.spawn(command, args, options);
    const child = this.last;
    const answer = this.answer(args);
    void Promise.resolve().then(() => {
      if ('error' in answer) {
        child.emit('error', answer.error);
        return;
      }
      if (answer.stdout) {
        child.stdout.emit('data', Buffer.from(answer.stdout));
      }
      if (answer.stderr) {
        child.stderr.emit('data', Buffer.from(answer.stderr));
      }
      child.emit('close', answer.code);
    });
    return process;
  }
}

describe('GitProjectRepositoryAdapter', () => {
  let spawner: ScriptedGitSpawner;
  let adapter: GitProjectRepositoryAdapter;
  const commands = () => spawner.spawned.map(call => call.args);

  beforeEach(() => {
    spawner = new ScriptedGitSpawner();
    adapter = new GitProjectRepositoryAdapter(spawner);
  });

  it('should start a repository on main and commit every file, with an identity of its own when git has none', async () => {
    spawner.answer = args => (args[0] === 'config' && args[1] !== '--local' ? { code: 1 } : { code: 0 });

    await adapter.initialize('/workspaces/shop');

    expect(commands()).toEqual([
      ['init', '--initial-branch=main'],
      ['config', 'user.name'],
      ['config', '--local', 'user.name', 'Agent Remote Control'],
      ['config', 'user.email'],
      ['config', '--local', 'user.email', 'agent-remote-control@localhost.invalid'],
      ['add', '--all'],
      ['-c', 'commit.gpgsign=false', 'commit', '--message', 'chore: create the project from a template'],
    ]);
  });

  it('should run git in the folder, through the spawner, with its output piped', async () => {
    await adapter.initialize('/workspaces/shop');

    expect(spawner.spawned[0]?.options).toEqual({ cwd: '/workspaces/shop', stdio: ['ignore', 'pipe', 'pipe'] });
  });

  it('should keep the identity git already has', async () => {
    spawner.answer = args => (args[0] === 'config' ? { code: 0, stdout: 'Ada\n' } : { code: 0 });

    await adapter.initialize('/workspaces/shop');

    expect(commands().filter(args => args.includes('--local'))).toEqual([]);
  });

  it('should fail with what git printed, or with its exit code when it printed nothing', async () => {
    spawner.answer = args => (args[0] === 'add' ? { code: 128, stderr: 'fatal: nope\n' } : { code: 0 });
    await expect(adapter.initialize('/workspaces/shop')).rejects.toThrow('git add failed: fatal: nope');

    spawner.answer = () => ({ code: 1 });
    await expect(adapter.initialize('/workspaces/shop')).rejects.toThrow('git init failed: exit code 1');
  });

  it('should fail with the reason git could not start', async () => {
    spawner.answer = () => ({ error: Object.assign(new Error('spawn git EACCES'), { code: 'EACCES' }) });

    await expect(adapter.initialize('/workspaces/shop')).rejects.toThrow('git init failed: spawn git EACCES');
  });
});
