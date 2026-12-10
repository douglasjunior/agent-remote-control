import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import type { ProjectPreview } from '../../projects/models/project-preview.model.js';
import { IProjectPreviewPort } from '../../projects/ports/project-preview.port.js';
import { ITaskFoldersPort } from '../../workspace/ports/task-folders.port.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';


export type PreviewTarget = {
  readonly project: string;
  readonly task?: PreviewTask;
  /** Where the preview runs: the project folder, or the folder of the task. */
  readonly folder: string;
  /** How the project runs its previews; `null` while none is recorded. A task folder mirrors its project, so it runs the same. */
  readonly preview: ProjectPreview | null;
};

export type PreviewTargetOutcome =
  | { readonly ok: true; readonly target: PreviewTarget }
  | Refused;

type FolderOutcome = { readonly ok: true; readonly folder: string } | Refused;

/**
 * The folder a preview is asked for and the project's preview it runs. A client names a project and, for a task folder, the conversation and
 * task: the path is always resolved here, from the workspace and the task folders, and never taken from the client.
 */
@Injectable()
export class PreviewTargetService {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectPreviewPort) private readonly previews: IProjectPreviewPort,
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort,
  ) {}

  async resolve(project: string, task?: PreviewTask): Promise<PreviewTargetOutcome> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, ...failureOf('preview.unknownProject', { project }) };
    }
    const folder: FolderOutcome = task === undefined
      ? { ok: true, folder: this.workspace.resolveRepositoryPath(project) }
      : await this.resolveTaskFolder(project, task);
    if (!folder.ok) {
      return folder;
    }
    return {
      ok: true,
      target: { project, ...(task !== undefined && { task }), folder: folder.folder, preview: await this.previews.get(project) },
    };
  }

  /** Resolves a task of a conversation to its project and task folder without requiring the caller to name the project. */
  async resolveTask(conversationId: string, taskId: string): Promise<PreviewTargetOutcome> {
    const artifact = await this.artifacts.get(conversationId, taskId);
    if (artifact?.type !== 'task' || artifact.projectName === null) {
      return { ok: false, ...failureOf('preview.unknownTask', { taskId }) };
    }
    return this.resolve(artifact.projectName, { conversationId, taskId });
  }

  /** The ids of the tasks of the conversation whose folder exists, which are the ones a preview can show. */
  async previewableTasks(conversationId: string): Promise<readonly string[]> {
    const ids: string[] = [];
    for (const artifact of await this.artifacts.list(conversationId)) {
      if (artifact.type === 'task' && artifact.projectName !== null && await this.hasFolder(conversationId, artifact.id)) {
        ids.push(artifact.id);
      }
    }
    return ids;
  }

  /** The ports the services of the project folder's previews had last. */
  ports(project: string): Promise<ReadonlyMap<string, number>> {
    return this.previews.ports(project);
  }

  async savePort(project: string, service: string, port: number): Promise<void> {
    await this.previews.savePort(project, service, port);
  }

  private async resolveTaskFolder(project: string, task: PreviewTask): Promise<FolderOutcome> {
    const artifact = await this.artifacts.get(task.conversationId, task.taskId);
    if (artifact?.type !== 'task' || artifact.projectName !== project) {
      return { ok: false, ...failureOf('preview.unknownTaskOfProject', { taskId: task.taskId, project }) };
    }
    if (!(await this.hasFolder(task.conversationId, task.taskId))) {
      return { ok: false, ...failureOf('preview.taskWithoutFolder', { taskId: task.taskId }) };
    }
    return { ok: true, folder: this.taskFolders.resolvePath(task.conversationId, task.taskId) };
  }

  /** `resolvePath` throws for a name that is not a safe folder name, which no folder can have. */
  private async hasFolder(conversationId: string, taskId: string): Promise<boolean> {
    try {
      return await this.taskFolders.exists(conversationId, taskId);
    } catch {
      return false;
    }
  }
}
