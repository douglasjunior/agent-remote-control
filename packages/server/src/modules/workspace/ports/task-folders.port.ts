import type { TaskFolder, TaskFolderRelease, TaskFolderRequest } from '../models/task-folder.model.js';


/**
 * The working trees of the tasks of a conversation, each one a folder under `.worktrees` of the workspaces root that
 * mirrors a project: a git worktree of every repository the task touches, at the same relative path. The clones of
 * the project stay on their default branch for the agent that administers repositories.
 */
export interface ITaskFoldersPort {
  /** Where the folder lives, whether or not it exists. */
  resolvePath(conversationId: string, name: string): string;
  /** The repositories of a project folder, relative to it; empty for a project that holds none. */
  listRepositories(projectName: string): Promise<readonly string[]>;
  /**
   * Creates the folder or completes it, and returns it. A new folder gets the git-ignored files the project lists and
   * its set-up command. A failure on one repository removes the worktrees and branches this call created.
   */
  prepare(request: TaskFolderRequest): Promise<TaskFolder>;
  /** Adds the worktree of another repository of the project to the folder. */
  extend(request: TaskFolderRequest, repository: string): Promise<TaskFolder>;
  /** Whether the folder is there, which a session needs before it loads. */
  exists(conversationId: string, name: string): Promise<boolean>;
  /**
   * Removes the worktrees without forcing, the innermost first, and stops at the first one with uncommitted work,
   * which stays. Then prunes the clones it touched and deletes each branch the remote shows merged.
   */
  release(conversationId: string, name: string): Promise<TaskFolderRelease>;
}

export const ITaskFoldersPort = Symbol('ITaskFoldersPort');
