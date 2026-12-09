import { Inject, Injectable } from '@nestjs/common';
import { join } from 'node:path';

import { IGitAvailabilityPort } from '../../requirements/ports/git-availability.port.js';
import { IFileLockPort } from '../../storage/ports/file-lock.port.js';
import type { GitRevertResult, IProjectGitPort, ProjectGitState } from '../ports/project-git.port.js';
import { IWorkspaceCommandPort } from '../ports/workspace-command.port.js';
import { IWorkspacePort } from '../ports/workspace.port.js';


const LOCK_OPTIONS = { timeoutMs: 300_000, staleMs: 300_000 };

@Injectable()
export class GitProjectAdapter implements IProjectGitPort {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IWorkspaceCommandPort) private readonly commands: IWorkspaceCommandPort,
    @Inject(IFileLockPort) private readonly lock: IFileLockPort,
    @Inject(IGitAvailabilityPort) private readonly gitAvailability: IGitAvailabilityPort,
  ) {}

  async inspect(projectName: string): Promise<ProjectGitState> {
    if (!await this.gitAvailability.isAvailable()) {
      return { kind: 'git_missing' };
    }
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    const gitDir = await this.commands.run(projectPath, 'git', ['rev-parse', '--git-dir']);
    if (gitDir.exitCode !== 0 || gitDir.output.trim() !== '.git') {
      return { kind: 'not_a_repo' };
    }

    const headResult = await this.commands.run(projectPath, 'git', ['rev-parse', '--verify', 'HEAD']);
    const head = headResult.exitCode === 0 ? headResult.output.trim() : null;

    const branchResult = await this.commands.run(projectPath, 'git', ['symbolic-ref', '--short', 'HEAD']);
    const branch = branchResult.exitCode === 0 ? branchResult.output.trim() : null;

    const defaultBranch = await this.resolveDefaultBranch(projectPath);
    const isOnDefaultBranch = branch !== null && defaultBranch !== null && branch === defaultBranch;

    const statusResult = await this.commands.run(projectPath, 'git', ['status', '--porcelain']);
    const dirty = statusResult.exitCode !== 0 || statusResult.output.trim() !== '';

    return {
      kind: 'ready',
      head,
      branch,
      defaultBranch,
      isOnDefaultBranch,
      dirty,
    };
  }

  async listCommitsSince(projectName: string, sinceHead: string | null): Promise<readonly string[]> {
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    const args = sinceHead ? ['rev-list', '--reverse', `${sinceHead}..HEAD`] : ['rev-list', '--reverse', 'HEAD'];
    const result = await this.commands.run(projectPath, 'git', args);
    if (result.exitCode !== 0) {
      throw new Error(`git rev-list failed: ${result.output.trim() || `exit code ${result.exitCode}`}`);
    }
    return result.output.split('\n').map(line => line.trim()).filter(Boolean);
  }

  async isAncestor(projectName: string, commit: string): Promise<boolean> {
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    const result = await this.commands.run(projectPath, 'git', ['merge-base', '--is-ancestor', commit, 'HEAD']);
    if (result.exitCode === 0) {
      return true;
    }
    if (result.exitCode === 1) {
      return false;
    }
    throw new Error(`git merge-base failed: ${result.output.trim() || `exit code ${result.exitCode}`}`);
  }

  async isReverted(projectName: string, commit: string): Promise<boolean> {
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    const result = await this.commands.run(
      projectPath,
      'git',
      ['log', '--fixed-strings', `--grep=This reverts commit ${commit}`, '--format=%H', '-n', '1', `${commit}..HEAD`],
    );
    if (result.exitCode !== 0) {
      throw new Error(`git log failed: ${result.output.trim() || `exit code ${result.exitCode}`}`);
    }
    return result.output.trim() !== '';
  }

  async isMergeCommit(projectName: string, commit: string): Promise<boolean> {
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    const result = await this.commands.run(projectPath, 'git', ['rev-list', '--parents', '-n', '1', commit]);
    if (result.exitCode !== 0) {
      throw new Error(`git rev-list failed: ${result.output.trim() || `exit code ${result.exitCode}`}`);
    }
    return result.output.trim().split(/\s+/).length > 2;
  }

  async stashPush(projectName: string, message: string): Promise<string | null> {
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    return this.lock.withLock(join(projectPath, '.git', 'arc-task-folders.lock'), async () => {
      const before = await this.stashRef(projectPath);
      const pushed = await this.commands.run(projectPath, 'git', ['stash', 'push', '--include-untracked', '-m', message]);
      if (pushed.exitCode !== 0) {
        throw new Error(`git stash push failed: ${pushed.output.trim() || `exit code ${pushed.exitCode}`}`);
      }
      const after = await this.stashRef(projectPath);
      return after !== null && after !== before ? after : null;
    }, LOCK_OPTIONS);
  }

  async stashDrop(projectName: string, stashSha: string): Promise<void> {
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    await this.lock.withLock(join(projectPath, '.git', 'arc-task-folders.lock'), async () => {
      const ref = await this.findStashRef(projectPath, stashSha);
      const dropped = await this.commands.run(projectPath, 'git', ['stash', 'drop', ref]);
      if (dropped.exitCode !== 0) {
        throw new Error(`git stash drop failed: ${dropped.output.trim() || `exit code ${dropped.exitCode}`}`);
      }
    }, LOCK_OPTIONS);
  }

  async stashPop(projectName: string, stashSha: string): Promise<void> {
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    await this.lock.withLock(join(projectPath, '.git', 'arc-task-folders.lock'), async () => {
      const ref = await this.findStashRef(projectPath, stashSha);
      const popped = await this.commands.run(projectPath, 'git', ['stash', 'pop', ref]);
      if (popped.exitCode !== 0) {
        throw new Error(`git stash pop failed: ${popped.output.trim() || `exit code ${popped.exitCode}`}`);
      }
    }, LOCK_OPTIONS);
  }

  private async findStashRef(projectPath: string, stashSha: string): Promise<string> {
    const listed = await this.commands.run(projectPath, 'git', ['stash', 'list', '--format=%H%x09%gd']);
    if (listed.exitCode !== 0) {
      throw new Error(`git stash list failed: ${listed.output.trim() || `exit code ${listed.exitCode}`}`);
    }
    for (const line of listed.output.split('\n')) {
      const [sha, ref] = line.trim().split('\t');
      if (sha === stashSha && ref) {
        return ref;
      }
    }
    throw new Error(`Stash ${stashSha.slice(0, 7)} was not found.`);
  }

  private async stashRef(projectPath: string): Promise<string | null> {
    const result = await this.commands.run(projectPath, 'git', ['rev-parse', '--verify', '--quiet', 'refs/stash']);
    return result.exitCode === 0 ? result.output.trim() : null;
  }

  async revertCommits(projectName: string, commits: readonly string[]): Promise<GitRevertResult> {
    if (commits.length === 0) {
      return { ok: true };
    }
    const projectPath = this.workspace.resolveRepositoryPath(projectName);
    return this.lock.withLock(join(projectPath, '.git', 'arc-task-folders.lock'), async () => {
      const newestFirst = [...commits].reverse();
      const result = await this.commands.run(projectPath, 'git', ['revert', '--no-edit', ...newestFirst]);
      if (result.exitCode === 0) {
        return { ok: true };
      }
      await this.commands.run(projectPath, 'git', ['revert', '--abort']);
      return { ok: false, error: result.output.trim() || 'git revert failed' };
    }, LOCK_OPTIONS);
  }

  private async resolveDefaultBranch(projectPath: string): Promise<string | null> {
    const originHead = await this.commands.run(projectPath, 'git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
    if (originHead.exitCode === 0) {
      const ref = originHead.output.trim();
      const stripped = ref.replace(/^origin\//, '');
      if (stripped) {
        return stripped;
      }
    }
    if (await this.refExists(projectPath, 'refs/heads/main')) {
      return 'main';
    }
    if (await this.refExists(projectPath, 'refs/heads/master')) {
      return 'master';
    }
    const branchesResult = await this.commands.run(projectPath, 'git', ['for-each-ref', '--format=%(refname:short)', 'refs/heads']);
    if (branchesResult.exitCode === 0) {
      const branches = branchesResult.output.split('\n').map(line => line.trim()).filter(Boolean);
      if (branches.length === 1) {
        return branches[0]!;
      }
    }
    return null;
  }

  private async refExists(projectPath: string, reference: string): Promise<boolean> {
    return (await this.commands.run(projectPath, 'git', ['show-ref', '--verify', '--quiet', reference])).exitCode === 0;
  }
}
