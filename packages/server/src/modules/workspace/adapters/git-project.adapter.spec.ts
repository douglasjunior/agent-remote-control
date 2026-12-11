import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ChildSpawnerService } from '../../child-processes/services/child-spawner.service.js';
import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';
import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { workspaceDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubGitAvailability } from '../../requirements/testing/stub-git-availability.js';
import { createNodeFileLock } from '../../storage/testing/node-locked-files.js';
import type { IWorkspaceCommandPort, WorkspaceCommandResult } from '../ports/workspace-command.port.js';

import { GitProjectAdapter } from './git-project.adapter.js';
import { LocalWorkspaceAdapter } from './local-workspace.adapter.js';
import { NodeWorkspaceCommandAdapter } from './node-workspace-command.adapter.js';


const IDENTITY = {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...IDENTITY }, stdio: ['ignore', 'pipe', 'pipe'] });
}

function initRepository(path: string, branch = 'main'): void {
  mkdirSync(path, { recursive: true });
  git(path, 'init', '-q', '-b', branch);
  git(path, 'config', 'user.name', 'Test');
  git(path, 'config', 'user.email', 'test@example.com');
  writeFileSync(join(path, 'README.md'), 'readme\n');
  git(path, 'add', '.');
  git(path, 'commit', '-q', '-m', 'init');
}

function commitFile(cwd: string, name: string, content = name): string {
  writeFileSync(join(cwd, name), content);
  git(cwd, 'add', name);
  git(cwd, 'commit', '-q', '-m', `add ${name}`);
  return git(cwd, 'rev-parse', 'HEAD').trim();
}

const registry = new StubChildProcessRegistry();

describe('GitProjectAdapter', () => {
  let root: string;
  let adapter: GitProjectAdapter;
  let gitAvailability: StubGitAvailability;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'arc-project-git-'));
    gitAvailability = new StubGitAvailability();
    adapter = new GitProjectAdapter(
      new LocalWorkspaceAdapter(workspaceDirectoryAt(root)),
      new NodeWorkspaceCommandAdapter(new ChildSpawnerService(new StubChildEnvironment(process.env), registry, new StubUserShell()), registry),
      createNodeFileLock(),
      gitAvailability,
    );
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('should say git is missing, running nothing, when the machine has no git that runs', async () => {
    const ran: string[] = [];
    const commands = {
      run: async (_cwd: string, command: string) => {
        ran.push(command);
        return { exitCode: 0, output: '' };
      },
      runShell: async () => ({ exitCode: 0, output: '' }),
    };
    const withoutGit = new GitProjectAdapter(new LocalWorkspaceAdapter(workspaceDirectoryAt(root)), commands, createNodeFileLock(), new StubGitAvailability(false));
    mkdirSync(join(root, 'app', '.git'), { recursive: true });

    expect(await withoutGit.inspect('app')).toEqual({ kind: 'git_missing' });
    expect(ran).toEqual([]);
  });

  it('should return not_a_repo when the project folder is not a git repository', async () => {
    mkdirSync(join(root, 'plain'), { recursive: true });
    expect(await adapter.inspect('plain')).toEqual({ kind: 'not_a_repo' });
  });

  it('should inspect a clean repo on its default main branch', async () => {
    const project = join(root, 'app');
    initRepository(project, 'main');
    const head = git(project, 'rev-parse', 'HEAD').trim();

    expect(await adapter.inspect('app')).toEqual({
      kind: 'ready',
      head,
      branch: 'main',
      defaultBranch: 'main',
      isOnDefaultBranch: true,
      dirty: false,
    });
  });

  it('should detect dirty working tree and non-default branch', async () => {
    const project = join(root, 'app');
    initRepository(project, 'main');
    git(project, 'checkout', '-q', '-b', 'feat/x');
    writeFileSync(join(project, 'dirty.txt'), 'uncommitted\n');

    const state = await adapter.inspect('app');
    expect(state).toMatchObject({
      kind: 'ready',
      branch: 'feat/x',
      defaultBranch: 'main',
      isOnDefaultBranch: false,
      dirty: true,
    });
  });

  it('should resolve default branch from origin/HEAD, master, single branch, or null when ambiguous', async () => {
    const withRemote = join(root, 'with-remote');
    const bare = join(root, 'bare.git');
    initRepository(withRemote, 'trunk');
    mkdirSync(bare);
    git(bare, 'init', '-q', '--bare', '-b', 'trunk');
    git(withRemote, 'remote', 'add', 'origin', bare);
    git(withRemote, 'push', '-q', 'origin', 'trunk');
    git(withRemote, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
    expect(await adapter.inspect('with-remote')).toMatchObject({ defaultBranch: 'trunk', isOnDefaultBranch: true });

    const withMaster = join(root, 'with-master');
    initRepository(withMaster, 'master');
    expect(await adapter.inspect('with-master')).toMatchObject({ defaultBranch: 'master', isOnDefaultBranch: true });

    const single = join(root, 'single');
    initRepository(single, 'develop');
    expect(await adapter.inspect('single')).toMatchObject({ defaultBranch: 'develop', isOnDefaultBranch: true });

    const ambiguous = join(root, 'ambiguous');
    initRepository(ambiguous, 'develop');
    git(ambiguous, 'branch', 'other');
    expect(await adapter.inspect('ambiguous')).toMatchObject({ defaultBranch: null, isOnDefaultBranch: false });
  });

  it('should handle detached HEAD and unborn HEAD', async () => {
    const detached = join(root, 'detached');
    initRepository(detached, 'main');
    const sha = git(detached, 'rev-parse', 'HEAD').trim();
    git(detached, 'checkout', '-q', '--detach', sha);
    expect(await adapter.inspect('detached')).toMatchObject({ head: sha, branch: null, defaultBranch: 'main', isOnDefaultBranch: false });

    const unborn = join(root, 'unborn');
    mkdirSync(unborn, { recursive: true });
    git(unborn, 'init', '-q', '-b', 'main');
    expect(await adapter.inspect('unborn')).toMatchObject({ head: null, branch: 'main', defaultBranch: null, isOnDefaultBranch: false, dirty: false });
  });

  it('should list commits since a starting HEAD or from root when starting HEAD is null', async () => {
    const project = join(root, 'app');
    initRepository(project, 'main');
    const first = git(project, 'rev-parse', 'HEAD').trim();
    const second = commitFile(project, 'a.txt', 'a\n');
    const third = commitFile(project, 'b.txt', 'b\n');

    expect(await adapter.listCommitsSince('app', first)).toEqual([second, third]);
    expect(await adapter.listCommitsSince('app', null)).toEqual([first, second, third]);
    await expect(adapter.listCommitsSince('app', 'deadbeefdeadbeef')).rejects.toThrow('git rev-list failed');
  });

  it('should check ancestry, merge commits, and stash/pop/drop uncommitted work without touching ignored files', async () => {
    const project = join(root, 'app');
    initRepository(project, 'main');
    const c1 = commitFile(project, 'a.txt', 'a\n');
    git(project, 'checkout', '-q', '-b', 'side');
    const side = commitFile(project, 'side.txt', 'side\n');
    git(project, 'checkout', '-q', 'main');
    commitFile(project, 'main.txt', 'main\n');
    git(project, 'merge', '-q', '--no-ff', 'side', '-m', 'merge side');
    const mergeSha = git(project, 'rev-parse', 'HEAD').trim();

    git(project, 'checkout', '-q', '--orphan', 'orphan');
    git(project, 'rm', '-rf', '-q', '.');
    const orphanSha = commitFile(project, 'orphan.txt', 'orphan\n');
    git(project, 'checkout', '-q', 'main');

    expect(await adapter.isAncestor('app', c1)).toBe(true);
    expect(await adapter.isReverted('app', c1)).toBe(false);
    expect(await adapter.isAncestor('app', side)).toBe(true);
    expect(await adapter.isAncestor('app', orphanSha)).toBe(false);
    expect(await adapter.isMergeCommit('app', c1)).toBe(false);
    expect(await adapter.isMergeCommit('app', mergeSha)).toBe(true);

    expect(await adapter.stashPush('app', 'empty')).toBeNull();

    commitFile(project, '.gitignore', 'ignored.log\n');
    writeFileSync(join(project, 'ignored.log'), 'keep me\n');
    writeFileSync(join(project, 'a.txt'), 'modified\n');
    writeFileSync(join(project, 'staged.txt'), 'staged\n');
    git(project, 'add', 'staged.txt');
    writeFileSync(join(project, 'untracked.txt'), 'remove me\n');

    const stashSha = await adapter.stashPush('app', 'arc-undo-T-1');
    expect(stashSha).toMatch(/^[0-9a-f]{40}$/);
    expect(git(project, 'status', '--porcelain').trim()).toBe('');
    expect(existsSync(join(project, 'ignored.log'))).toBe(true);
    expect(existsSync(join(project, 'untracked.txt'))).toBe(false);

    // Push a second stash on top so pop/drop must locate our stash by SHA rather than stash@{0}
    writeFileSync(join(project, 'other.txt'), 'newer stash\n');
    const newerSha = await adapter.stashPush('app', 'newer');
    expect(newerSha).not.toBeNull();

    await adapter.stashPop('app', stashSha!);
    expect(existsSync(join(project, 'untracked.txt'))).toBe(true);
    expect(existsSync(join(project, 'other.txt'))).toBe(false);

    const reStashed = await adapter.stashPush('app', 'arc-undo-T-1');
    expect(reStashed).not.toBeNull();
    await adapter.stashDrop('app', reStashed!);
    await adapter.stashDrop('app', newerSha!);
    expect(git(project, 'status', '--porcelain').trim()).toBe('');
    expect(existsSync(join(project, 'ignored.log'))).toBe(true);
    await expect(adapter.stashDrop('app', 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef')).rejects.toThrow('Stash deadbee was not found.');
  });

  it('should revert commits newest first and return ok, or abort on conflict', async () => {
    const project = join(root, 'app');
    initRepository(project, 'main');
    const c1 = commitFile(project, 'file.txt', 'one\n');
    const c2 = commitFile(project, 'file.txt', 'two\n');

    expect(await adapter.revertCommits('app', [])).toEqual({ ok: true });
    expect(await adapter.isReverted('app', c1)).toBe(false);
    expect(await adapter.revertCommits('app', [c1, c2])).toEqual({ ok: true });
    expect(await adapter.isReverted('app', c1)).toBe(true);
    expect(await adapter.isReverted('app', c2)).toBe(true);
    expect(existsSync(join(project, 'file.txt'))).toBe(false);

    // Conflict: modify file.txt in another commit so reverting c1 alone conflicts
    const c3 = commitFile(project, 'conflict.txt', 'v1\n');
    commitFile(project, 'conflict.txt', 'v2\n');
    const failed = await adapter.revertCommits('app', [c3]);
    expect(failed.ok).toBe(false);
    expect(git(project, 'status', '--porcelain').trim()).toBe('');
  });

  it('should handle empty origin/HEAD output and non-zero for-each-ref or empty revert error output', async () => {
    const commands: IWorkspaceCommandPort = {
      async run(_cwd, _cmd, args): Promise<WorkspaceCommandResult> {
        if (args[0] === 'rev-parse' && args[1] === '--git-dir') return { exitCode: 0, output: '.git\n' };
        if (args[0] === 'symbolic-ref' && args[2] === 'refs/remotes/origin/HEAD') return { exitCode: 0, output: 'origin/\n' };
        if (args[0] === 'for-each-ref') return { exitCode: 1, output: '' };
        if (args[0] === 'revert' && args[1] === '--no-edit') return { exitCode: 1, output: '' };
        if (args[0] === 'merge-base') return { exitCode: 2, output: '' };
        if (args[0] === 'rev-list' && args[1] === '--parents') return { exitCode: 1, output: '' };
        if (args[0] === 'rev-list') return { exitCode: 1, output: '' };
        if (args[0] === 'stash' && args[1] === 'list') return { exitCode: 0, output: 'abc1234\tstash@{0}\n' };
        if (args[0] === 'stash' && args[1] === 'push') return { exitCode: 1, output: '' };
        if (args[0] === 'stash' && args[1] === 'drop') return { exitCode: 1, output: '' };
        if (args[0] === 'stash' && args[1] === 'pop') return { exitCode: 1, output: '' };
        return { exitCode: 1, output: '' };
      },
      async runShell() {
        return { exitCode: 0, output: '' };
      },
    };
    const stubAdapter = new GitProjectAdapter(new LocalWorkspaceAdapter(workspaceDirectoryAt(root)), commands, createNodeFileLock(), gitAvailability);
    mkdirSync(join(root, 'app', '.git'), { recursive: true });
    expect(await stubAdapter.inspect('app')).toMatchObject({ kind: 'ready', defaultBranch: null });
    expect(await stubAdapter.revertCommits('app', ['abc'])).toMatchObject({ ok: false, error: 'git revert failed' });
    await expect(stubAdapter.listCommitsSince('app', 'abc')).rejects.toThrow('git rev-list failed: exit code 1');
    await expect(stubAdapter.isAncestor('app', 'abc')).rejects.toThrow('git merge-base failed: exit code 2');
    await expect(stubAdapter.isReverted('app', 'abc')).rejects.toThrow('git log failed: exit code 1');
    await expect(stubAdapter.isMergeCommit('app', 'abc')).rejects.toThrow('git rev-list failed: exit code 1');
    await expect(stubAdapter.stashPush('app', 'msg')).rejects.toThrow('git stash push failed: exit code 1');
    await expect(stubAdapter.stashDrop('app', 'abc1234')).rejects.toThrow('git stash drop failed: exit code 1');
    await expect(stubAdapter.stashPop('app', 'abc1234')).rejects.toThrow('git stash pop failed: exit code 1');

    const listFailCommands: IWorkspaceCommandPort = {
      async run(): Promise<WorkspaceCommandResult> {
        return { exitCode: 1, output: 'list failed' };
      },
      async runShell() {
        return { exitCode: 0, output: '' };
      },
    };
    const listFailAdapter = new GitProjectAdapter(new LocalWorkspaceAdapter(workspaceDirectoryAt(root)), listFailCommands, createNodeFileLock(), gitAvailability);
    await expect(listFailAdapter.stashDrop('app', 'abc1234')).rejects.toThrow('git stash list failed: list failed');
  });
});
