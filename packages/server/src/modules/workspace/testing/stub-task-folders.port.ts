import type { TaskFolder, TaskFolderRelease, TaskFolderRequest } from '../models/task-folder.model.js';
import type { ITaskFoldersPort } from '../ports/task-folders.port.js';


/** Task folders kept in memory: it records what was prepared and released, and creates nothing on disk. */
export class StubTaskFoldersPort implements ITaskFoldersPort {
  /** The repositories of each project folder; a project without an entry holds none, so its agents share its folder. */
  repositories: Record<string, readonly string[]> = {};
  readonly prepared: TaskFolderRequest[] = [];
  readonly extended: { readonly request: TaskFolderRequest; readonly repository: string }[] = [];
  readonly released: string[] = [];
  /** What the next `prepare` and `release` calls reject with, once each. */
  failPrepare: Error | undefined;
  failRelease: Error | undefined;
  setupFailures: readonly string[] = [];
  releaseResult: TaskFolderRelease = { released: true, kept: [], deletedBranches: [] };
  /** The folders that exist; a prepared folder is added. */
  readonly existing = new Set<string>();

  resolvePath(conversationId: string, name: string): string {
    return `/workspaces/.worktrees/${conversationId}/${name}`;
  }

  async listRepositories(projectName: string): Promise<readonly string[]> {
    return this.repositories[projectName] ?? [];
  }

  async prepare(request: TaskFolderRequest): Promise<TaskFolder> {
    if (this.failPrepare) {
      const error = this.failPrepare;
      this.failPrepare = undefined;
      throw error;
    }
    this.prepared.push(request);
    const path = this.resolvePath(request.conversationId, request.name);
    this.existing.add(path);
    return { path, branch: request.branch, repositories: request.repositories ?? this.repositories[request.projectName] ?? [], setupFailures: this.setupFailures };
  }

  async extend(request: TaskFolderRequest, repository: string): Promise<TaskFolder> {
    this.extended.push({ request, repository });
    return this.prepare({ ...request, repositories: [repository] });
  }

  async exists(conversationId: string, name: string): Promise<boolean> {
    return this.existing.has(this.resolvePath(conversationId, name));
  }

  async release(conversationId: string, name: string): Promise<TaskFolderRelease> {
    if (this.failRelease) {
      const error = this.failRelease;
      this.failRelease = undefined;
      throw error;
    }
    this.released.push(`${conversationId}/${name}`);
    return this.releaseResult;
  }
}
