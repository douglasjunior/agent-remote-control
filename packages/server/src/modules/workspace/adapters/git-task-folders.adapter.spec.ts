import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ChildSpawnerService } from '../../child-processes/services/child-spawner.service.js';
import { StubChildEnvironment } from '../../child-processes/testing/stub-child-environment.js';
import { StubChildProcessRegistry } from '../../child-processes/testing/stub-child-process-registry.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { workspaceDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubGitAvailability } from '../../requirements/testing/stub-git-availability.js';
import { createNodeFileLock } from '../../storage/testing/node-locked-files.js';
import { IWorkspaceCommandPort, type WorkspaceCommandOptions, type WorkspaceCommandResult } from '../ports/workspace-command.port.js';
import { ProjectTaskFolderConfigService } from '../services/project-task-folder-config.service.js';
import { TaskFoldersChangeNotifierService } from '../services/task-folders-change-notifier.service.js';

import { GitTaskFoldersAdapter } from './git-task-folders.adapter.js';
import { LocalWorkspaceAdapter } from './local-workspace.adapter.js';
import { NodeWorkspaceCommandAdapter } from './node-workspace-command.adapter.js';


const IDENTITY = {
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
};

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...IDENTITY }, stdio: ['ignore', 'pipe', 'pipe'] });
}

function initRepository(path: string): void {
  mkdirSync(path, { recursive: true });
  git(path, 'init', '-q', '-b', 'main');
  writeFileSync(join(path, 'README.md'), 'readme\n');
  git(path, 'add', '.');
  git(path, 'commit', '-q', '-m', 'init');
}

function commitFile(cwd: string, name: string, content = name): void {
  writeFileSync(join(cwd, name), content);
  git(cwd, 'add', name);
  git(cwd, 'commit', '-q', '-m', `add ${name}`);
}

function branches(cwd: string): string[] {
  return git(cwd, 'branch', '--format=%(refname:short)').split('\n').filter(Boolean);
}

/** Gives the clone a bare remote named origin that holds its main branch. */
function addRemote(clone: string, bare: string): void {
  mkdirSync(bare);
  git(bare, 'init', '-q', '--bare', '-b', 'main');
  git(clone, 'remote', 'add', 'origin', bare);
  git(clone, 'push', '-q', 'origin', 'main');
  git(clone, 'fetch', '-q', 'origin');
}

const registry = new StubChildProcessRegistry();

/** Runs the real commands, except that the set-up commands are recorded and not run. */
class RecordingCommands implements IWorkspaceCommandPort {
  readonly shell: { cwd: string; command: string; env?: Readonly<Record<string, string>> }[] = [];
  exitCode = 0;
  /** Git commands, by their first arguments, that fail instead of running. */
  failing: string[] = [];
  onRun?: (cwd: string, command: string, args: readonly string[]) => WorkspaceCommandResult | undefined;
  private readonly real = new NodeWorkspaceCommandAdapter(new ChildSpawnerService(new StubChildEnvironment(process.env), registry, new StubUserShell()), registry);

  async run(cwd: string, command: string, args: readonly string[], options?: { readonly timeoutMs?: number }): Promise<WorkspaceCommandResult> {
    const intercepted = this.onRun?.(cwd, command, args);
    if (intercepted !== undefined) {
      return intercepted;
    }
    const line = args.join(' ');
    if (this.failing.some(prefix => line.startsWith(prefix))) {
      return { exitCode: 1, output: `${prefix(line)} failed` };
    }
    return this.real.run(cwd, command, args, options);
  }

  async runShell(cwd: string, command: string, options?: WorkspaceCommandOptions): Promise<WorkspaceCommandResult> {
    this.shell.push({ cwd, command, ...(options?.env !== undefined && { env: options.env }) });
    return { exitCode: this.exitCode, output: this.exitCode === 0 ? '' : 'install failed' };
  }
}

function prefix(line: string): string {
  return line.split(' ').slice(0, 2).join(' ');
}

describe('GitTaskFoldersAdapter', () => {
  let base: string;
  let commands: RecordingCommands;
  let adapter: GitTaskFoldersAdapter;
  let gitAvailability: StubGitAvailability;
  let changes: { conversationId: string; taskId: string; change: string }[];

  const project = (name: string) => join(base, name);
  const request = (overrides: Partial<Parameters<GitTaskFoldersAdapter['prepare']>[0]> = {}) => ({
    conversationId: 'c1', name: 'T-3', projectName: 'shop', branch: 'feat/t-3-login', ...overrides,
  });

  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'arc-task-folders-')));
    commands = new RecordingCommands();
    const workspace = new LocalWorkspaceAdapter(workspaceDirectoryAt(base));
    const notifier = new TaskFoldersChangeNotifierService();
    changes = [];
    notifier.onChange(change => void changes.push(change));
    gitAvailability = new StubGitAvailability();
    adapter = new GitTaskFoldersAdapter(workspace, commands, createNodeFileLock(), new ProjectTaskFolderConfigService(), notifier, gitAvailability);
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  describe('a project that is one repository', () => {
    beforeEach(() => {
      initRepository(project('shop'));
    });

    it('should prepare a worktree on a new branch and leave the clone on its default branch', async () => {
      const folder = await adapter.prepare(request());

      expect(folder).toEqual({ path: join(base, '.worktrees', 'c1', 'T-3'), branch: 'feat/t-3-login', repositories: ['.'], setupFailures: [] });
      expect(git(folder.path, 'branch', '--show-current').trim()).toBe('feat/t-3-login');
      expect(git(project('shop'), 'branch', '--show-current').trim()).toBe('main');
      expect(git(project('shop'), 'status', '--porcelain')).toBe('');
      expect(await adapter.exists('c1', 'T-3')).toBe(true);
    });

    it('should hide the task folders from the project list of the workspace', async () => {
      await adapter.prepare(request());

      await expect(new LocalWorkspaceAdapter(workspaceDirectoryAt(base)).listProjectFolders()).resolves.toEqual(['shop']);
    });

    it('should reuse an existing branch at its tip', async () => {
      git(project('shop'), 'branch', 'feat/t-3-login');
      git(project('shop'), 'worktree', 'add', '-q', join(base, 'elsewhere'), 'feat/t-3-login');
      commitFile(join(base, 'elsewhere'), 'tip.txt');
      git(project('shop'), 'worktree', 'remove', join(base, 'elsewhere'));

      const folder = await adapter.prepare(request());

      expect(readFileSync(join(folder.path, 'tip.txt'), 'utf8')).toBe('tip.txt');
    });

    it('should start from the remote branch of the same name when the clone has no local one', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      git(project('shop'), 'branch', 'feat/t-3-login');
      git(project('shop'), 'push', '-q', 'origin', 'feat/t-3-login');
      git(project('shop'), 'branch', '-D', 'feat/t-3-login');

      const folder = await adapter.prepare(request());

      expect(git(folder.path, 'rev-parse', '--abbrev-ref', '@{upstream}').trim()).toBe('origin/feat/t-3-login');
    });

    it('should fail on a branch git refuses and on a branch another worktree holds', async () => {
      await expect(adapter.prepare(request({ branch: '-bad' }))).rejects.toThrow('check-ref-format');

      await adapter.prepare(request());
      await expect(adapter.prepare(request({ name: 'T-4' }))).rejects.toThrow('already');
      expect(await adapter.exists('c1', 'T-4')).toBe(false);
    });

    it('should leave a prepared folder as it is when prepared again', async () => {
      const first = await adapter.prepare(request());
      writeFileSync(join(first.path, 'wip.txt'), 'work');

      const second = await adapter.prepare(request());

      expect(second).toEqual(first);
      expect(readFileSync(join(first.path, 'wip.txt'), 'utf8')).toBe('work');
    });

    it('should tell when a folder is created, not when a prepared one is prepared again', async () => {
      await adapter.prepare(request());
      await adapter.prepare(request());

      await rs.waitFor(() => expect(changes).toHaveLength(1));
      expect(changes).toEqual([{ conversationId: 'c1', taskId: 'T-3', change: 'created' }]);
    });

    it('should tell nothing for a folder that a failed preparation rolled back', async () => {
      await expect(adapter.prepare(request({ branch: 'not a branch' }))).rejects.toThrow();

      expect(changes).toEqual([]);
    });

    it('should refuse a repository the project does not have', async () => {
      await expect(adapter.prepare(request({ repositories: ['other'] }))).rejects.toThrow('"other" is not a git repository of project folder "shop"');
    });

    it('should copy the files the project lists, once, and run its set-up command once', async () => {
      mkdirSync(join(project('shop'), '.arc'));
      writeFileSync(join(project('shop'), '.arc', 'project.json'), '{"copy": [".env", ".claude", "missing.txt"], "setup": "make deps"}');
      writeFileSync(join(project('shop'), '.env'), 'TOKEN=1');
      mkdirSync(join(project('shop'), '.claude'));
      writeFileSync(join(project('shop'), '.claude', 'settings.local.json'), '{}');

      const folder = await adapter.prepare(request());
      writeFileSync(join(folder.path, '.env'), 'TOKEN=changed');
      await adapter.prepare(request());

      expect(readFileSync(join(folder.path, '.env'), 'utf8')).toBe('TOKEN=changed');
      expect(existsSync(join(folder.path, '.claude', 'settings.local.json'))).toBe(true);
      expect(commands.shell).toEqual([{ cwd: folder.path, command: 'make deps' }]);
    });

    it('should infer the set-up command from the lockfile, and run none without one', async () => {
      writeFileSync(join(project('shop'), 'pnpm-lock.yaml'), '');
      git(project('shop'), 'add', '.');
      git(project('shop'), 'commit', '-q', '-m', 'lockfile');

      const folder = await adapter.prepare(request());
      await adapter.prepare(request({ name: 'T-4', branch: 'feat/t-4' }));
      git(folder.path, 'rm', '-q', 'pnpm-lock.yaml');
      git(folder.path, 'commit', '-q', '-m', 'drop the lockfile');
      await adapter.prepare(request({ name: 'T-5', branch: 'feat/t-5' }));

      expect(commands.shell.map(({ command }) => command)).toEqual(['pnpm install --frozen-lockfile', 'pnpm install --frozen-lockfile', 'pnpm install --frozen-lockfile']);
    });

    it('should run an inferred install with the variables it needs', async () => {
      writeFileSync(join(project('shop'), 'Gemfile.lock'), '');
      git(project('shop'), 'add', '.');
      git(project('shop'), 'commit', '-q', '-m', 'lockfile');

      const folder = await adapter.prepare(request());

      expect(commands.shell).toEqual([{ cwd: folder.path, command: 'bundle install', env: { BUNDLE_FROZEN: 'true' } }]);
    });

    it('should report a failing set-up command and a copy that fails, and keep the folder', async () => {
      mkdirSync(join(project('shop'), '.arc'));
      writeFileSync(join(project('shop'), '.arc', 'project.json'), '{"copy": ["blocked"], "setup": "make deps"}');
      mkdirSync(join(project('shop'), 'blocked'));
      writeFileSync(join(project('shop'), 'blocked', 'secret'), 'x', { mode: 0o000 });
      commands.exitCode = 2;

      const folder = await adapter.prepare(request());

      expect(folder.setupFailures).toHaveLength(2);
      expect(folder.setupFailures[0]).toContain('copy blocked: ');
      expect(folder.setupFailures[1]).toContain('make deps');
      expect(folder.setupFailures[1]).toContain('exited with 2: install failed');
      expect(await adapter.exists('c1', 'T-3')).toBe(true);
    });

    it('should release a clean folder, keep an unmerged branch and prune the clone', async () => {
      const folder = await adapter.prepare(request());
      commitFile(folder.path, 'work.txt');

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: true, kept: [], deletedBranches: [] });
      expect(existsSync(folder.path)).toBe(false);
      expect(existsSync(join(base, '.worktrees'))).toBe(true);
      expect(branches(project('shop'))).toContain('feat/t-3-login');
      expect(git(project('shop'), 'worktree', 'list', '--porcelain')).not.toContain('T-3');
    });

    it('should tell when a folder goes away, and nothing when it stays or was never there', async () => {
      await adapter.prepare(request());
      await rs.waitFor(() => expect(changes).toHaveLength(1));
      commands.failing = ['status --porcelain'];
      await adapter.release('c1', 'T-3');
      commands.failing = [];
      await adapter.release('c1', 'T-9');
      expect(changes).toHaveLength(1);

      await adapter.release('c1', 'T-3');

      await rs.waitFor(() => expect(changes).toHaveLength(2));
      expect(changes[1]).toEqual({ conversationId: 'c1', taskId: 'T-3', change: 'released' });
      await adapter.release('c1', 'T-3');
      expect(changes).toHaveLength(2);
    });

    it('should release a folder when pruning the clone fails', async () => {
      const folder = await adapter.prepare(request());
      commands.failing = ['worktree prune'];

      const released = await adapter.release('c1', 'T-3');

      expect(released.released).toBe(true);
      expect(existsSync(folder.path)).toBe(false);
    });

    it('should write OS junk excludes to info/exclude idempotently', async () => {
      await adapter.prepare(request());
      await adapter.prepare(request({ name: 'T-4', branch: 'feat/t-4' }));

      const exclude = readFileSync(join(project('shop'), '.git', 'info', 'exclude'), 'utf8');
      expect(exclude).toContain('.DS_Store\nThumbs.db\ndesktop.ini\n');
      expect(exclude.match(/\.DS_Store/g)).toHaveLength(1);
    });

    it('should release a folder with OS junk and ignored files and delete its merged branch', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      writeFileSync(join(project('shop'), '.gitignore'), 'node_modules\n');
      git(project('shop'), 'add', '.gitignore');
      git(project('shop'), 'commit', '-q', '-m', 'ignore node_modules');
      git(project('shop'), 'push', '-q', 'origin', 'main');

      const folder = await adapter.prepare(request());
      writeFileSync(join(folder.path, '.DS_Store'), 'junk');
      writeFileSync(join(folder.path, 'Thumbs.db'), 'junk');
      writeFileSync(join(folder.path, 'desktop.ini'), 'junk');
      mkdirSync(join(folder.path, 'node_modules', 'pkg'), { recursive: true });
      writeFileSync(join(folder.path, 'node_modules', 'pkg', 'index.js'), 'module.exports = 1;');

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: true, kept: [], deletedBranches: ['feat/t-3-login'] });
      expect(existsSync(folder.path)).toBe(false);
      expect(branches(project('shop'))).toEqual(['main']);
    });

    it('should keep the folder when git status or worktree remove fails', async () => {
      const folder = await adapter.prepare(request());
      commands.failing = ['status --porcelain'];

      const statusFailed = await adapter.release('c1', 'T-3');

      expect(statusFailed).toEqual({ released: false, kept: ['.: status --porcelain failed'], deletedBranches: [] });
      expect(existsSync(folder.path)).toBe(true);

      commands.failing = ['worktree remove'];

      const removeFailed = await adapter.release('c1', 'T-3');

      expect(removeFailed).toEqual({ released: false, kept: ['.: worktree remove failed'], deletedBranches: [] });
      expect(existsSync(folder.path)).toBe(true);
      expect(existsSync(join(project('shop'), '.git', 'worktrees', 'T-3'))).toBe(true);
      expect(changes.filter(change => change.change === 'released')).toEqual([]);
    });

    it('should complete folder removal and prune when git worktree remove fails after dropping the admin entry', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      const folder = await adapter.prepare(request());
      const adminDir = join(project('shop'), '.git', 'worktrees', 'T-3');
      commands.onRun = (_cwd, _command, args) => {
        if (args[0] === 'worktree' && args[1] === 'remove') {
          rmSync(adminDir, { recursive: true, force: true });
          return { exitCode: 1, output: 'error: failed to delete: Directory not empty' };
        }
        return undefined;
      };

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: true, kept: [], deletedBranches: ['feat/t-3-login'] });
      expect(existsSync(folder.path)).toBe(false);
      expect(git(project('shop'), 'worktree', 'list', '--porcelain')).not.toContain('T-3');
      await rs.waitFor(() => expect(changes.filter(change => change.change === 'released')).toHaveLength(1));
    });

    it('should complete folder removal and prune when git worktree remove fails after deleting the worktree .git file', async () => {
      const folder = await adapter.prepare(request());
      commands.onRun = (_cwd, _command, args) => {
        if (args[0] === 'worktree' && args[1] === 'remove') {
          rmSync(join(folder.path, '.git'), { force: true });
          return { exitCode: 1, output: 'error: failed to delete: Directory not empty' };
        }
        return undefined;
      };

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: true, kept: [], deletedBranches: ['feat/t-3-login'] });
      expect(existsSync(folder.path)).toBe(false);
      expect(existsSync(join(project('shop'), '.git', 'worktrees', 'T-3'))).toBe(false);
      await rs.waitFor(() => expect(changes.filter(change => change.change === 'released')).toHaveLength(1));
    });

    it('should not delete a half-removed worktree that lies outside the task folders', async () => {
      const folder = await adapter.prepare(request());
      const elsewhere = join(base, 'elsewhere');
      renameSync(folder.path, elsewhere);
      symlinkSync(elsewhere, folder.path);
      commands.onRun = (_cwd, _command, args) => {
        if (args[0] === 'worktree' && args[1] === 'remove') {
          rmSync(join(project('shop'), '.git', 'worktrees', 'T-3'), { recursive: true, force: true });
          return { exitCode: 1, output: 'error: failed to delete: Directory not empty' };
        }
        return undefined;
      };

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: false, kept: ['.: it is outside the task folders, so it is not deleted'], deletedBranches: [] });
      expect(existsSync(join(elsewhere, 'README.md'))).toBe(true);
    });

    it('should never force the removal of a worktree with uncommitted work', async () => {
      const folder = await adapter.prepare(request());
      writeFileSync(join(folder.path, 'unsaved.txt'), 'work');

      const released = await adapter.release('c1', 'T-3');

      expect(released.released).toBe(false);
      expect(released.kept).toEqual([expect.stringContaining('.: ')]);
      expect(readFileSync(join(folder.path, 'unsaved.txt'), 'utf8')).toBe('work');
    });

    it('should delete the branch once the remote default branch contains it', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      const folder = await adapter.prepare(request());
      commitFile(folder.path, 'work.txt');
      git(folder.path, 'push', '-q', 'origin', 'feat/t-3-login');
      git(project('shop'), 'merge', '-q', '--no-ff', '-m', 'merge', 'feat/t-3-login');
      git(project('shop'), 'push', '-q', 'origin', 'main');

      const released = await adapter.release('c1', 'T-3');

      expect(released.deletedBranches).toEqual(['feat/t-3-login']);
      expect(branches(project('shop'))).toEqual(['main']);
    });

    it('should delete the branch of a work the remote default branch holds as a squash', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      const folder = await adapter.prepare(request());
      commitFile(folder.path, 'work.txt');
      git(project('shop'), 'merge', '-q', '--squash', 'feat/t-3-login');
      git(project('shop'), 'commit', '-q', '-m', 'squash');
      git(project('shop'), 'push', '-q', 'origin', 'main');

      const released = await adapter.release('c1', 'T-3');

      expect(released.deletedBranches).toEqual(['feat/t-3-login']);
    });

    it('should keep the branch while the remote default branch lacks its work', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      const folder = await adapter.prepare(request());
      commitFile(folder.path, 'work.txt');

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: true, kept: [], deletedBranches: [] });
      expect(branches(project('shop'))).toContain('feat/t-3-login');
    });

    it('should delete a merged branch compared with the checked-out branch when the clone has no remote', async () => {
      const folder = await adapter.prepare(request());
      commitFile(folder.path, 'work.txt');
      git(project('shop'), 'merge', '-q', '--no-ff', '-m', 'merge', 'feat/t-3-login');

      const released = await adapter.release('c1', 'T-3');

      expect(released.deletedBranches).toEqual(['feat/t-3-login']);
      expect(branches(project('shop'))).toEqual(['main']);
    });

    it('should keep the branch while the checked-out branch lacks its work when the clone has no remote', async () => {
      const folder = await adapter.prepare(request());
      commitFile(folder.path, 'work.txt');

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: true, kept: [], deletedBranches: [] });
      expect(branches(project('shop'))).toContain('feat/t-3-login');
    });

    it('should keep the branch when the clone has no remote and sits on a detached head', async () => {
      await adapter.prepare(request());
      git(project('shop'), 'checkout', '-q', '--detach');

      const released = await adapter.release('c1', 'T-3');

      expect(released.deletedBranches).toEqual([]);
    });

    it('should keep the branch when the remote sets no head and does not hold the checked-out branch', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      git(project('shop'), 'remote', 'set-head', 'origin', '-d');
      git(project('shop'), 'checkout', '-q', '-b', 'local-only');
      await adapter.prepare(request());

      const released = await adapter.release('c1', 'T-3');

      expect(released.deletedBranches).toEqual([]);
    });

    it('should find the remote default branch from origin/HEAD when the remote sets it', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      git(project('shop'), 'remote', 'set-head', 'origin', 'main');
      await adapter.prepare(request());

      const released = await adapter.release('c1', 'T-3');

      expect(released.deletedBranches).toEqual(['feat/t-3-login']);
    });

    it('should keep the branch of a worktree that was left on a detached head', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      const folder = await adapter.prepare(request());
      git(folder.path, 'checkout', '-q', '--detach');

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: true, kept: [], deletedBranches: [] });
      expect(branches(project('shop'))).toContain('feat/t-3-login');
    });

    it('should delete a merged branch while the clone sits on a detached head', async () => {
      addRemote(project('shop'), join(base, 'remote.git'));
      await adapter.prepare(request());
      git(project('shop'), 'checkout', '-q', '--detach');

      const released = await adapter.release('c1', 'T-3');

      expect(released.deletedBranches).toEqual(['feat/t-3-login']);
    });

    it('should keep a folder whose repository is gone', async () => {
      const folder = await adapter.prepare(request());
      rmSync(project('shop'), { recursive: true, force: true });

      const released = await adapter.release('c1', 'T-3');

      expect(released).toEqual({ released: false, kept: ['.: its repository is gone'], deletedBranches: [] });
      expect(existsSync(folder.path)).toBe(true);
    });

    it('should release a folder that is not there', async () => {
      await expect(adapter.release('c1', 'T-9')).resolves.toEqual({ released: true, kept: [], deletedBranches: [] });
    });

    it('should prepare a folder again after one deleted by hand', async () => {
      const folder = await adapter.prepare(request());
      rmSync(folder.path, { recursive: true, force: true });
      git(project('shop'), 'worktree', 'prune');

      await expect(adapter.prepare(request())).resolves.toMatchObject({ repositories: ['.'] });
    });
  });

  describe('a project that is a plain folder with clones', () => {
    beforeEach(() => {
      initRepository(project('shop/repositories/api'));
      initRepository(project('shop/repositories/web'));
      writeFileSync(join(project('shop'), 'NOTES.md'), 'notes');
    });

    it('should list its repositories', async () => {
      await expect(adapter.listRepositories('shop')).resolves.toEqual(['repositories/api', 'repositories/web']);
    });

    it('should mirror every repository at its relative path and leave out the loose files', async () => {
      const folder = await adapter.prepare(request());

      expect(folder.repositories).toEqual(['repositories/api', 'repositories/web']);
      expect(git(join(folder.path, 'repositories', 'api'), 'branch', '--show-current').trim()).toBe('feat/t-3-login');
      expect(git(join(folder.path, 'repositories', 'web'), 'branch', '--show-current').trim()).toBe('feat/t-3-login');
      expect(existsSync(join(folder.path, 'NOTES.md'))).toBe(false);
    });

    it('should prepare only the repositories the task touches, and extend the folder with another', async () => {
      const first = await adapter.prepare(request({ repositories: ['repositories/api'] }));
      const second = await adapter.extend(request(), 'repositories/web');

      expect(first.repositories).toEqual(['repositories/api']);
      expect(second.repositories).toEqual(['repositories/api', 'repositories/web']);
    });

    it('should run an inferred set-up command in each repository that has a lockfile', async () => {
      writeFileSync(join(project('shop/repositories/web'), 'package-lock.json'), '{}');
      git(project('shop/repositories/web'), 'add', '.');
      git(project('shop/repositories/web'), 'commit', '-q', '-m', 'lockfile');

      const folder = await adapter.prepare(request());

      expect(commands.shell).toEqual([{ cwd: join(folder.path, 'repositories', 'web'), command: 'npm ci' }]);
    });

    it('should roll every worktree and branch back when one repository fails', async () => {
      git(project('shop/repositories/web'), 'worktree', 'add', '-q', '-b', 'feat/t-3-login', join(base, 'busy-web'));

      await expect(adapter.prepare(request())).rejects.toThrow('already');

      expect(await adapter.exists('c1', 'T-3')).toBe(false);
      expect(branches(project('shop/repositories/api'))).toEqual(['main']);
      expect(git(project('shop/repositories/api'), 'worktree', 'list', '--porcelain')).not.toContain('T-3');
    });

    it('should report the failure of the repository even when the rollback cannot remove a worktree or its branch', async () => {
      git(project('shop/repositories/web'), 'worktree', 'add', '-q', '-b', 'feat/t-3-login', join(base, 'busy-web'));
      commands.failing = ['worktree remove', 'branch -D'];

      await expect(adapter.prepare(request())).rejects.toThrow('already');

      expect(branches(project('shop/repositories/api'))).toContain('feat/t-3-login');
    });

    it('should keep a folder that already existed when an extension fails', async () => {
      await adapter.prepare(request({ repositories: ['repositories/api'] }));
      git(project('shop/repositories/web'), 'worktree', 'add', '-q', '-b', 'feat/t-3-login', join(base, 'busy-web'));

      await expect(adapter.extend(request(), 'repositories/web')).rejects.toThrow('already');

      expect(await adapter.exists('c1', 'T-3')).toBe(true);
    });

    it('should release the repositories one by one and stop at the first one with uncommitted work', async () => {
      const folder = await adapter.prepare(request());
      writeFileSync(join(folder.path, 'repositories', 'api', 'unsaved.txt'), 'work');

      const released = await adapter.release('c1', 'T-3');

      expect(released.released).toBe(false);
      expect(released.kept).toEqual([expect.stringContaining('repositories/api: ')]);
      expect(existsSync(join(folder.path, 'repositories', 'api', 'unsaved.txt'))).toBe(true);
      expect(branches(project('shop/repositories/web'))).toContain('feat/t-3-login');
    });
  });

  describe('a repository that holds clones of its own', () => {
    beforeEach(() => {
      initRepository(project('shop'));
      initRepository(project('shop/repositories/api'));
      writeFileSync(join(project('shop'), '.git', 'info', 'exclude'), '# local excludes');
    });

    it('should put a worktree of the inner clone inside the outer one and keep both statuses clean', async () => {
      const folder = await adapter.prepare(request());

      expect(folder.repositories).toEqual(['.', 'repositories/api']);
      expect(git(join(folder.path, 'repositories', 'api'), 'branch', '--show-current').trim()).toBe('feat/t-3-login');
      expect(git(folder.path, 'status', '--porcelain')).toBe('');
      expect(readFileSync(join(project('shop'), '.git', 'info', 'exclude'), 'utf8')).toBe('# local excludes\n.DS_Store\nThumbs.db\ndesktop.ini\n/repositories/api\n');
    });

    it('should not repeat an exclusion it already wrote', async () => {
      await adapter.prepare(request());
      await adapter.prepare(request({ name: 'T-4', branch: 'feat/t-4' }));

      expect(readFileSync(join(project('shop'), '.git', 'info', 'exclude'), 'utf8').match(/repositories\/api/g)).toHaveLength(1);
    });

    it('should create the exclusions when the clone has no exclude file yet', async () => {
      rmSync(join(project('shop'), '.git', 'info', 'exclude'));

      await adapter.prepare(request());

      expect(readFileSync(join(project('shop'), '.git', 'info', 'exclude'), 'utf8')).toBe('.DS_Store\nThumbs.db\ndesktop.ini\n/repositories/api\n');
    });

    it('should create the outer worktree first when only the inner repository is asked for', async () => {
      const folder = await adapter.prepare(request({ repositories: ['repositories/api'] }));

      expect(folder.repositories).toEqual(['.', 'repositories/api']);
    });

    it('should release the inner worktree before the outer one, and keep both when the inner one refuses', async () => {
      const folder = await adapter.prepare(request());
      writeFileSync(join(folder.path, 'repositories', 'api', 'unsaved.txt'), 'work');

      const refused = await adapter.release('c1', 'T-3');
      rmSync(join(folder.path, 'repositories', 'api', 'unsaved.txt'));
      const released = await adapter.release('c1', 'T-3');

      expect(refused.kept).toEqual([expect.stringContaining('repositories/api: ')]);
      expect(existsSync(join(folder.path, '.git'))).toBe(false);
      expect(released.released).toBe(true);
      expect(git(project('shop'), 'worktree', 'list', '--porcelain')).not.toContain('T-3');
      expect(git(project('shop/repositories/api'), 'worktree', 'list', '--porcelain')).not.toContain('T-3');
    });
  });

  describe('a machine without a git that runs', () => {
    it('should refuse a task folder and keep one that exists, running no git command', async () => {
      gitAvailability.available = false;
      const ran: string[] = [];
      commands.onRun = (_cwd, command) => {
        ran.push(command);
        return undefined;
      };

      await expect(adapter.prepare(request({ projectName: 'shop' })))
        .rejects.toThrow('Git is not installed on the computer that runs ARC, so project folder "shop" has no task folder.');
      expect(await adapter.release('c1', 'T-1')).toEqual({ released: false, kept: ['T-1: git is not installed on the computer that runs ARC'], deletedBranches: [] });
      expect(ran).toEqual([]);
    });
  });

  describe('a project without a repository', () => {
    it('should have no task folder', async () => {
      mkdirSync(project('docs'));

      await expect(adapter.listRepositories('docs')).resolves.toEqual([]);
      await expect(adapter.prepare(request({ projectName: 'docs' }))).rejects.toThrow('holds no git repository');
    });
  });

  describe('resolvePath', () => {
    it('should place a folder under the hidden worktrees folder of the workspace', () => {
      expect(adapter.resolvePath('c1', 'T-1')).toBe(join(base, '.worktrees', 'c1', 'T-1'));
    });

    it.each([['..', 'T-1'], ['c1', '../x'], ['c1', 'a/b'], ['c1', '.'], ['', 'T-1']])('should refuse the names %s and %s', (conversationId, name) => {
      expect(() => adapter.resolvePath(conversationId, name)).toThrow('Invalid task folder name');
    });
  });
});
