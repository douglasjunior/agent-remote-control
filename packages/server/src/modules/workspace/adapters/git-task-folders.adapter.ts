import { Inject, Injectable, Logger } from '@nestjs/common';
import { appendFile, cp, mkdir, readdir, readFile, realpath, rm, rmdir, stat } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';

import { IGitAvailabilityPort } from '../../requirements/ports/git-availability.port.js';
import { IFileLockPort } from '../../storage/ports/file-lock.port.js';
import type { TaskFolder, TaskFolderRelease, TaskFolderRequest } from '../models/task-folder.model.js';
import { ITaskFoldersChangeNotifierPort } from '../ports/task-folders-change-notifier.port.js';
import { ITaskFoldersPort } from '../ports/task-folders.port.js';
import { IWorkspaceCommandPort } from '../ports/workspace-command.port.js';
import { IWorkspacePort } from '../ports/workspace.port.js';
import { ProjectTaskFolderConfigService } from '../services/project-task-folder-config.service.js';
import { discoverRepositories } from '../utils/repository-discovery.util.js';
import { inferSetupCommand, type SetupCommand } from '../utils/setup-command.util.js';


export const TASK_FOLDERS_DIRECTORY = '.worktrees';

const SEGMENT = /^[\w.-]+$/;
/** A clone's git operations may wait for the other ones on it, a worktree of a large repository included. */
const LOCK_OPTIONS = { timeoutMs: 300_000, staleMs: 300_000 };
const SETUP_TIMEOUT_MS = 600_000;
const FETCH_TIMEOUT_MS = 60_000;
const OUTPUT_TAIL_CHARS = 600;
const MAX_WORKTREE_DEPTH = 6;
const OS_JUNK_EXCLUDES = ['.DS_Store', 'Thumbs.db', 'desktop.ini'] as const;

type CreatedWorktree = {
  readonly clone: string;
  readonly destination: string;
  readonly branch: string;
  readonly branchCreated: boolean;
};

type Inspected = { readonly clone: string; readonly branch: string; readonly adminDir: string };

/**
 * Task folders as git worktrees. A folder mirrors its project: the project itself when it is a repository, and each
 * clone inside it, at the same relative path. Every git operation on a clone runs behind a lock of that clone, which
 * serves the other worktree operations of this process and of any other process on the disk.
 */
@Injectable()
export class GitTaskFoldersAdapter implements ITaskFoldersPort {
  private readonly logger = new Logger(GitTaskFoldersAdapter.name);

  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IWorkspaceCommandPort) private readonly commands: IWorkspaceCommandPort,
    @Inject(IFileLockPort) private readonly lock: IFileLockPort,
    private readonly projectConfig: ProjectTaskFolderConfigService,
    @Inject(ITaskFoldersChangeNotifierPort) private readonly changes: ITaskFoldersChangeNotifierPort,
    @Inject(IGitAvailabilityPort) private readonly gitAvailability: IGitAvailabilityPort,
  ) {}

  resolvePath(conversationId: string, name: string): string {
    for (const segment of [conversationId, name]) {
      if (!SEGMENT.test(segment) || segment === '.' || segment === '..') {
        throw new Error(`Invalid task folder name: "${segment}"`);
      }
    }
    return join(this.workspace.getBaseDirectory(), TASK_FOLDERS_DIRECTORY, conversationId, name);
  }

  listRepositories(projectName: string): Promise<readonly string[]> {
    return discoverRepositories(this.workspace.resolveRepositoryPath(projectName));
  }

  async exists(conversationId: string, name: string): Promise<boolean> {
    return this.isDirectory(this.resolvePath(conversationId, name));
  }

  async prepare(request: TaskFolderRequest): Promise<TaskFolder> {
    if (!await this.gitAvailability.isAvailable()) {
      throw new Error(`Git is not installed on the computer that runs ARC, so project folder "${request.projectName}" has no task folder. Settings › General says how to install it.`);
    }
    const available = await this.listRepositories(request.projectName);
    if (available.length === 0) {
      throw new Error(`Project folder "${request.projectName}" holds no git repository, so it has no task folder.`);
    }
    const unknown = (request.repositories ?? []).find(repository => !available.includes(repository));
    if (unknown !== undefined) {
      throw new Error(`"${unknown}" is not a git repository of project folder "${request.projectName}". Its repositories: ${available.join(', ')}.`);
    }
    return this.ensure(request, available, request.repositories ?? available);
  }

  async extend(request: TaskFolderRequest, repository: string): Promise<TaskFolder> {
    return this.prepare({ ...request, repositories: [repository] });
  }

  async release(conversationId: string, name: string): Promise<TaskFolderRelease> {
    const root = this.resolvePath(conversationId, name);
    if (!await this.gitAvailability.isAvailable()) {
      return { released: false, kept: [`${name}: git is not installed on the computer that runs ARC`], deletedBranches: [] };
    }
    const existed = await this.isDirectory(root);
    const kept: string[] = [];
    const removed = new Map<string, Set<string>>();
    for (const worktree of await this.findWorktrees(root)) {
      const name = relative(root, worktree) || '.';
      const inspected = await this.inspect(worktree);
      if (!inspected) {
        kept.push(`${name}: its repository is gone`);
        break;
      }
      const refusal = await this.removeWorktree(inspected.clone, worktree, inspected.adminDir);
      if (refusal !== undefined) {
        kept.push(`${name}: ${refusal}`);
        break;
      }
      removed.set(inspected.clone, (removed.get(inspected.clone) ?? new Set()).add(inspected.branch));
    }
    const deletedBranches: string[] = [];
    for (const [clone, branches] of removed) {
      await this.withCloneLock(clone, () => this.git(clone, ['worktree', 'prune'])).catch(() => undefined);
      for (const branch of branches) {
        if (await this.deleteIfMerged(clone, branch)) {
          deletedBranches.push(branch);
        }
      }
    }
    if (kept.length === 0) {
      await rm(root, { recursive: true, force: true });
      await rmdir(dirname(root)).catch(() => undefined);
      if (existed) {
        this.changes.notify({ conversationId, taskId: name, change: 'released' });
      }
    }
    return { released: kept.length === 0, kept, deletedBranches };
  }

  private async ensure(request: TaskFolderRequest, available: readonly string[], wanted: readonly string[]): Promise<TaskFolder> {
    const projectPath = this.workspace.resolveRepositoryPath(request.projectName);
    const root = this.resolvePath(request.conversationId, request.name);
    await this.git(projectPath, ['check-ref-format', '--branch', request.branch]);
    const config = await this.projectConfig.read(projectPath);
    const rootExisted = await this.isDirectory(root);
    const created: CreatedWorktree[] = [];
    try {
      for (const repository of this.withAncestors(wanted, available)) {
        const destination = repository === '.' ? root : join(root, repository);
        if (await this.isWorktree(destination)) {
          continue;
        }
        await mkdir(dirname(destination), { recursive: true });
        created.push(await this.addWorktree(join(projectPath, repository), destination, this.nestedIn(repository, available), request));
      }
    } catch (error) {
      await this.rollback(created, root, rootExisted);
      throw error;
    }
    const setupFailures = created.length > 0 ? await this.setUp(projectPath, root, created, config, rootExisted) : [];
    const present: string[] = [];
    for (const repository of available) {
      if (await this.isWorktree(repository === '.' ? root : join(root, repository))) {
        present.push(repository);
      }
    }
    if (!rootExisted) {
      this.changes.notify({ conversationId: request.conversationId, taskId: request.name, change: 'created' });
    }
    return { path: root, branch: request.branch, repositories: present, setupFailures };
  }

  /** A repository nested in another one needs the outer worktree in place first, since the inner one lives inside it. */
  private withAncestors(wanted: readonly string[], available: readonly string[]): readonly string[] {
    return available.filter(candidate => candidate === '.' || wanted.some(path => path === candidate || path.startsWith(`${candidate}/`)));
  }

  /** The paths of the other repositories inside `repository`, relative to it. */
  private nestedIn(repository: string, available: readonly string[]): readonly string[] {
    const prefix = repository === '.' ? '' : `${repository}/`;
    return available.filter(other => other !== '.' && other !== repository && other.startsWith(prefix)).map(other => other.slice(prefix.length));
  }

  private addWorktree(
    clone: string,
    destination: string,
    nested: readonly string[],
    { branch }: TaskFolderRequest,
  ): Promise<CreatedWorktree> {
    return this.withCloneLock(clone, async () => {
      await this.git(clone, ['worktree', 'prune']);
      await this.writeExcludes(clone, nested);
      if (await this.refExists(clone, `refs/heads/${branch}`)) {
        await this.git(clone, ['worktree', 'add', destination, branch]);
        return { clone, destination, branch, branchCreated: false };
      }
      const start = await this.startPoint(clone, branch);
      await this.git(clone, ['worktree', 'add', '-b', branch, destination, start]);
      return { clone, destination, branch, branchCreated: true };
    });
  }

  /** The branch the remote has under the same name, else the branch the clone has checked out. */
  private async startPoint(clone: string, branch: string): Promise<string> {
    return await this.refExists(clone, `refs/remotes/origin/${branch}`) ? `origin/${branch}` : 'HEAD';
  }

  /** OS junk and clones nested in a repository stay out of its status, for every worktree of it, without touching its `.gitignore`. */
  private async writeExcludes(clone: string, nested: readonly string[]): Promise<void> {
    const file = join(clone, '.git', 'info', 'exclude');
    const current = await readFile(file, 'utf8').catch(() => '');
    const known = new Set(current.split('\n'));
    const missing = [...OS_JUNK_EXCLUDES, ...nested.map(path => `/${path}`)].filter(line => !known.has(line));
    if (missing.length > 0) {
      await mkdir(dirname(file), { recursive: true });
      await appendFile(file, `${current === '' || current.endsWith('\n') ? '' : '\n'}${missing.join('\n')}\n`);
    }
  }

  private async rollback(created: readonly CreatedWorktree[], root: string, rootExisted: boolean): Promise<void> {
    for (const { clone, destination, branch, branchCreated } of [...created].reverse()) {
      await this.withCloneLock(clone, async () => {
        await this.git(clone, ['worktree', 'remove', '--force', destination]).catch(() => undefined);
        if (branchCreated) {
          await this.git(clone, ['branch', '-D', branch]).catch(() => undefined);
        }
      });
    }
    this.logger.warn(`[Task Folder Rolled Back] ${root}`);
    if (!rootExisted) {
      await rm(root, { recursive: true, force: true });
    }
  }

  /** Copies the git-ignored files the project lists and runs the set-up command; a failure is reported, not fatal. */
  private async setUp(
    projectPath: string,
    root: string,
    created: readonly CreatedWorktree[],
    config: { readonly copy: readonly string[]; readonly setup?: string },
    rootExisted: boolean,
  ): Promise<readonly string[]> {
    const failures: string[] = [];
    for (const path of config.copy) {
      const source = join(projectPath, path);
      if (await this.isPresent(source) && !await this.isPresent(join(root, path))) {
        await mkdir(dirname(join(root, path)), { recursive: true });
        await cp(source, join(root, path), { recursive: true }).catch((error: unknown) => {
          failures.push(`copy ${path}: ${error instanceof Error ? error.message : String(error)}`);
        });
      }
    }
    const commands: (SetupCommand & { readonly cwd: string })[] = [];
    if (config.setup !== undefined) {
      if (!rootExisted) {
        commands.push({ cwd: root, command: config.setup });
      }
    } else {
      for (const { destination } of created) {
        const setup = inferSetupCommand(new Set(await readdir(destination)));
        if (setup) {
          commands.push({ cwd: destination, ...setup });
        }
      }
    }
    for (const { cwd, command, env } of commands) {
      const result = await this.commands.runShell(cwd, command, { timeoutMs: SETUP_TIMEOUT_MS, ...(env !== undefined && { env }) });
      if (result.exitCode !== 0) {
        this.logger.warn(`[Task Folder Setup Failed] ${cwd}: ${command}`);
        failures.push(`${command} (in ${cwd}) exited with ${result.exitCode}: ${result.output.trim().slice(-OUTPUT_TAIL_CHARS)}`);
      }
    }
    return failures;
  }

  /** The worktrees under `root`, the innermost first, so that removing one never deletes another with it. */
  private async findWorktrees(root: string): Promise<readonly string[]> {
    const found: string[] = [];
    const walk = async (path: string, depth: number): Promise<void> => {
      const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
      if (entries.some(entry => entry.name === '.git' && entry.isFile())) {
        found.push(path);
      }
      if (depth < MAX_WORKTREE_DEPTH) {
        for (const entry of entries) {
          if (entry.isDirectory() && entry.name !== '.git' && entry.name !== 'node_modules') {
            await walk(join(path, entry.name), depth + 1);
          }
        }
      }
    };
    await walk(root, 0);
    return found.sort((first, second) => second.split(sep).length - first.split(sep).length);
  }

  private async inspect(worktree: string): Promise<Inspected | undefined> {
    try {
      const commonDirectory = (await this.git(worktree, ['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
      const adminDir = (await this.git(worktree, ['rev-parse', '--path-format=absolute', '--git-dir'])).trim();
      const branch = (await this.git(worktree, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
      return { clone: dirname(commonDirectory), branch, adminDir };
    } catch {
      return undefined;
    }
  }

  /** `undefined` once the worktree is gone, otherwise why git kept it. */
  private removeWorktree(clone: string, worktree: string, adminDir: string): Promise<string | undefined> {
    return this.withCloneLock(clone, async () => {
      const status = await this.commands.run(worktree, 'git', ['status', '--porcelain']);
      if (status.exitCode !== 0) {
        return status.output.trim();
      }
      if (status.output.trim() !== '') {
        return 'contains modified or untracked files';
      }
      const result = await this.commands.run(clone, 'git', ['worktree', 'remove', '--force', worktree]);
      if (result.exitCode === 0) {
        return undefined;
      }
      if (await this.isDirectory(adminDir) && await this.isWorktree(worktree)) {
        return result.output.trim();
      }
      if (!(await this.isInsideTaskFolders(worktree))) {
        return 'it is outside the task folders, so it is not deleted';
      }
      await rm(worktree, { recursive: true, force: true });
      await this.commands.run(clone, 'git', ['worktree', 'prune']);
      return undefined;
    });
  }

  /**
   * Deletes the branch when the default branch holds its work: every commit is an ancestor of it (merge), or has an
   * equivalent patch in it (squash or rebase). The default branch is the remote's when the clone has an `origin`, else
   * the branch the clone has checked out. `git branch -d` would compare with the clone's own checkout.
   */
  private deleteIfMerged(clone: string, branch: string): Promise<boolean> {
    return this.withCloneLock(clone, async () => {
      const current = (await this.git(clone, ['symbolic-ref', '--short', 'HEAD']).catch(() => '')).trim();
      if (branch === 'HEAD') {
        return false;
      }
      const target = await this.defaultBranch(clone, current);
      if (!target) {
        return false;
      }
      const ancestor = await this.commands.run(clone, 'git', ['merge-base', '--is-ancestor', `refs/heads/${branch}`, target]);
      let merged = ancestor.exitCode === 0;
      if (!merged && ancestor.exitCode === 1) {
        const cherry = await this.commands.run(clone, 'git', ['cherry', target, `refs/heads/${branch}`]);
        merged = cherry.exitCode === 0 && cherry.output.split('\n').filter(Boolean).every(line => line.startsWith('-'));
      }
      return merged && (await this.commands.run(clone, 'git', ['branch', '-D', branch])).exitCode === 0;
    });
  }

  private async defaultBranch(clone: string, current: string): Promise<string | undefined> {
    if ((await this.commands.run(clone, 'git', ['remote', 'get-url', 'origin'])).exitCode !== 0) {
      return current ? `refs/heads/${current}` : undefined;
    }
    const remoteDefault = await this.remoteDefault(clone, current);
    if (remoteDefault) {
      await this.commands.run(clone, 'git', ['fetch', '--prune', 'origin'], { timeoutMs: FETCH_TIMEOUT_MS });
    }
    return remoteDefault;
  }

  private async remoteDefault(clone: string, current: string): Promise<string | undefined> {
    const head = await this.commands.run(clone, 'git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
    if (head.exitCode === 0) {
      return head.output.trim();
    }
    return current && await this.refExists(clone, `refs/remotes/origin/${current}`) ? `origin/${current}` : undefined;
  }

  private withCloneLock<T>(clone: string, work: () => Promise<T>): Promise<T> {
    return this.lock.withLock(join(clone, '.git', 'arc-task-folders.lock'), work, LOCK_OPTIONS);
  }

  private async git(cwd: string, args: readonly string[]): Promise<string> {
    const result = await this.commands.run(cwd, 'git', args);
    if (result.exitCode !== 0) {
      throw new Error(`git ${args.join(' ')} failed: ${result.output.trim()}`);
    }
    return result.output;
  }

  private async refExists(clone: string, reference: string): Promise<boolean> {
    return (await this.commands.run(clone, 'git', ['show-ref', '--verify', '--quiet', reference])).exitCode === 0;
  }

  private async isWorktree(path: string): Promise<boolean> {
    return stat(join(path, '.git')).then(stats => stats.isFile(), () => false);
  }

  /** Whether `path`, symbolic links resolved, lies under the directory that holds every task folder. */
  private async isInsideTaskFolders(path: string): Promise<boolean> {
    const [target, root] = await Promise.all([realpath(path), realpath(join(this.workspace.getBaseDirectory(), TASK_FOLDERS_DIRECTORY))]);
    const inside = relative(root, target);
    return inside !== '' && inside !== '..' && !inside.startsWith(`..${sep}`) && !isAbsolute(inside);
  }

  private async isDirectory(path: string): Promise<boolean> {
    return stat(path).then(stats => stats.isDirectory(), () => false);
  }

  private async isPresent(path: string): Promise<boolean> {
    return stat(path).then(() => true, () => false);
  }
}
