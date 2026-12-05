import type { GitRevertResult, IProjectGitPort, ProjectGitState } from '../ports/project-git.port.js';


export class StubProjectGitPort implements IProjectGitPort {
  state: ProjectGitState = {
    kind: 'ready',
    head: 'abc1234',
    branch: 'main',
    defaultBranch: 'main',
    isOnDefaultBranch: true,
    dirty: false,
  };

  stateByProject = new Map<string, ProjectGitState>();
  commitsByProject = new Map<string, readonly string[]>();
  listCommitsError: Error | undefined;
  nonAncestors = new Set<string>();
  revertedCommits = new Set<string>();
  mergeCommits = new Set<string>();
  stashPushResult: string | null = 'stashsha1';
  stashPushError: Error | undefined;
  stashDropError: Error | undefined;
  stashPopError: Error | undefined;
  readonly stashedMessages: { readonly projectName: string; readonly message: string }[] = [];
  readonly droppedStashes: { readonly projectName: string; readonly stashSha: string }[] = [];
  readonly poppedStashes: { readonly projectName: string; readonly stashSha: string }[] = [];
  revertResult: GitRevertResult = { ok: true };
  readonly revertCalls: { readonly projectName: string; readonly commits: readonly string[] }[] = [];

  async inspect(projectName: string): Promise<ProjectGitState> {
    return this.stateByProject.get(projectName) ?? this.state;
  }

  async listCommitsSince(projectName: string, _sinceHead: string | null): Promise<readonly string[]> {
    if (this.listCommitsError) {
      throw this.listCommitsError;
    }
    return this.commitsByProject.get(projectName) ?? [];
  }

  async isAncestor(_projectName: string, commit: string): Promise<boolean> {
    return !this.nonAncestors.has(commit);
  }

  async isReverted(_projectName: string, commit: string): Promise<boolean> {
    return this.revertedCommits.has(commit);
  }

  async isMergeCommit(_projectName: string, commit: string): Promise<boolean> {
    return this.mergeCommits.has(commit);
  }

  async stashPush(projectName: string, message: string): Promise<string | null> {
    if (this.stashPushError) {
      throw this.stashPushError;
    }
    this.stashedMessages.push({ projectName, message });
    return this.stashPushResult;
  }

  async stashDrop(projectName: string, stashSha: string): Promise<void> {
    if (this.stashDropError) {
      throw this.stashDropError;
    }
    this.droppedStashes.push({ projectName, stashSha });
  }

  async stashPop(projectName: string, stashSha: string): Promise<void> {
    if (this.stashPopError) {
      throw this.stashPopError;
    }
    this.poppedStashes.push({ projectName, stashSha });
  }

  async revertCommits(projectName: string, commits: readonly string[]): Promise<GitRevertResult> {
    this.revertCalls.push({ projectName, commits });
    return this.revertResult;
  }
}
