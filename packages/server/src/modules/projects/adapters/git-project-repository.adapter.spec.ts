import { StubProcessRunner } from '../../child-processes/testing/stub-process-runner.port.js';

import { GitProjectRepositoryAdapter } from './git-project-repository.adapter.js';


describe('GitProjectRepositoryAdapter', () => {
  let runner: StubProcessRunner;
  let adapter: GitProjectRepositoryAdapter;
  const commands = () => runner.runs.map(run => run.args);

  beforeEach(() => {
    runner = new StubProcessRunner();
    adapter = new GitProjectRepositoryAdapter(runner);
  });

  it('should start a repository on main and commit every file, with an identity of its own when git has none', async () => {
    runner.runResult = async (_command, args) => ({ exitCode: args[0] === 'config' && args[1] !== '--local' ? 1 : 0, output: '' });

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
    expect(runner.runs.every(run => run.command === 'git')).toBe(true);
  });

  it('should run git in the folder of the project', async () => {
    await adapter.initialize('/workspaces/shop');

    expect(new Set(runner.runs.map(run => run.cwd))).toEqual(new Set(['/workspaces/shop']));
  });

  it('should keep the identity git already has', async () => {
    runner.runResult = async (_command, args) => ({ exitCode: 0, output: args[0] === 'config' ? 'Ada\n' : '' });

    await adapter.initialize('/workspaces/shop');

    expect(commands().filter(args => args.includes('--local'))).toEqual([]);
  });

  it('should fail with what git printed, or with its exit code when it printed nothing', async () => {
    runner.runResult = async (_command, args) => (args[0] === 'add' ? { exitCode: 128, output: 'fatal: nope\n' } : { exitCode: 0, output: '' });
    await expect(adapter.initialize('/workspaces/shop')).rejects.toThrow('git add failed: fatal: nope');

    runner.runResult = async () => ({ exitCode: 1, output: '' });
    await expect(adapter.initialize('/workspaces/shop')).rejects.toThrow('git init failed: exit code 1');
  });
});
