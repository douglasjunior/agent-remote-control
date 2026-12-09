export type ProjectGitState =
  /** The machine has no `git` that runs, so the folder cannot be inspected. */
  | { readonly kind: 'git_missing' }
  | { readonly kind: 'not_a_repo' }
  | {
    readonly kind: 'ready';
    readonly head: string | null;
    readonly branch: string | null;
    readonly defaultBranch: string | null;
    readonly isOnDefaultBranch: boolean;
    readonly dirty: boolean;
  };

export type GitRevertResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: string };

/** Inspects a project folder's git repository and reverts or cleans direct-change changes. */
export interface IProjectGitPort {
  inspect(projectName: string): Promise<ProjectGitState>;
  listCommitsSince(projectName: string, sinceHead: string | null): Promise<readonly string[]>;
  isAncestor(projectName: string, commit: string): Promise<boolean>;
  isReverted(projectName: string, commit: string): Promise<boolean>;
  isMergeCommit(projectName: string, commit: string): Promise<boolean>;
  stashPush(projectName: string, message: string): Promise<string | null>;
  stashDrop(projectName: string, stashSha: string): Promise<void>;
  stashPop(projectName: string, stashSha: string): Promise<void>;
  revertCommits(projectName: string, commits: readonly string[]): Promise<GitRevertResult>;
}

export const IProjectGitPort = Symbol('IProjectGitPort');
