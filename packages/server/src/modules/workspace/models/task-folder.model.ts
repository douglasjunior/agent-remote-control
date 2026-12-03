/** What identifies one task folder and what to prepare in it. */
export type TaskFolderRequest = {
  readonly conversationId: string;
  /** The folder's name under the conversation: an artifact id, `<artifact id>-design` or `conversation`. */
  readonly name: string;
  /** The project folder of the workspaces root the task folder mirrors. */
  readonly projectName: string;
  /** Checked out in every repository of the folder: reused at its tip when the repository has it, created otherwise. */
  readonly branch: string;
  /** What a new branch starts from, in every repository; the checked-out branch of each clone when left out. */
  readonly baseBranch?: string;
  /** Paths of the repositories to prepare, relative to the project folder (`.` for the project itself); every repository of the project when left out. */
  readonly repositories?: readonly string[];
};

export type TaskFolder = {
  /** The folder the agents of the task start in. */
  readonly path: string;
  readonly branch: string;
  /** The repositories that have a worktree in the folder, relative to it. */
  readonly repositories: readonly string[];
  /** A set-up command that failed, with the end of its output; the folder is usable and the agent sees the failure. */
  readonly setupFailures: readonly string[];
};

export type TaskFolderRelease = {
  /** `false` when a worktree stayed because it holds work that is not committed, which also keeps the folder. */
  readonly released: boolean;
  /** The worktrees that stayed, with the reason git gave. */
  readonly kept: readonly string[];
  /** The branches deleted because the remote shows them merged. */
  readonly deletedBranches: readonly string[];
};

/** What a project asks for when its task folders are prepared, read from `.arc/project.json` in the project folder. */
export type ProjectTaskFolderConfig = {
  /** Git-ignored paths, relative to the project folder, copied from it into each new task folder. */
  readonly copy: readonly string[];
  /** Runs once in the new task folder; without it each repository runs the command its lockfile implies. */
  readonly setup?: string;
};
