import type { PreviewTask } from '@agent-remote-control/protocol/preview';
import { Inject, Injectable } from '@nestjs/common';

import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import { IProjectSettingsPort } from '../../projects/ports/project-settings.port.js';
import { ITaskFoldersPort } from '../../workspace/ports/task-folders.port.js';
import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';


export type PreviewTarget = {
  readonly project: string;
  readonly task?: PreviewTask;
  /** Where the preview runs: the project folder, or the folder of the task. */
  readonly folder: string;
  readonly setupCommand: string | null;
  readonly devCommand: string | null;
  readonly buildCommand: string | null;
  readonly outputDir: string | null;
  readonly workingDir: string | null;
  readonly recordedBy: string | null;
  readonly previewPort: number | null;
};

export type PreviewTargetOutcome =
  | { readonly ok: true; readonly target: PreviewTarget }
  | { readonly ok: false; readonly error: string };

type FolderOutcome = { readonly ok: true; readonly folder: string } | { readonly ok: false; readonly error: string };

/**
 * The folder and commands a preview is asked for. A client names a project and, for a task folder, the conversation and
 * task: the path is always resolved here, from the workspace and the task folders, and never taken from the client.
 */
@Injectable()
export class PreviewTargetService {
  constructor(
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    @Inject(IProjectSettingsPort) private readonly projectSettings: IProjectSettingsPort,
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort,
  ) {}

  async resolve(project: string, task?: PreviewTask): Promise<PreviewTargetOutcome> {
    if (!(await this.workspace.listProjectFolders()).includes(project)) {
      return { ok: false, error: `Unknown project "${project}"` };
    }
    const folder: FolderOutcome = task === undefined
      ? { ok: true, folder: this.workspace.resolveRepositoryPath(project) }
      : await this.resolveTaskFolder(project, task);
    if (!folder.ok) {
      return folder;
    }
    const { setupCommand, devCommand, buildCommand, outputDir, workingDir, recordedBy, previewPort } = await this.projectSettings.get(project);
    return {
      ok: true,
      target: { project, ...(task !== undefined && { task }), folder: folder.folder, setupCommand, devCommand, buildCommand, outputDir, workingDir, recordedBy, previewPort },
    };
  }

  /** Resolves a task of a conversation to its project and task folder without requiring the caller to name the project. */
  async resolveTask(conversationId: string, taskId: string): Promise<PreviewTargetOutcome> {
    const artifact = await this.artifacts.get(conversationId, taskId);
    if (artifact?.type !== 'task' || artifact.projectName === null) {
      return { ok: false, error: `Unknown task "${taskId}"` };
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

  async saveCommands(
    project: string,
    change: { setupCommand?: string | null; devCommand?: string; buildCommand?: string; outputDir?: string; workingDir?: string | null; recordedBy?: string },
  ): Promise<void> {
    await this.projectSettings.save(project, change);
  }

  async savePreviewPort(project: string, previewPort: number): Promise<void> {
    await this.projectSettings.save(project, { previewPort });
  }

  private async resolveTaskFolder(project: string, task: PreviewTask): Promise<FolderOutcome> {
    const artifact = await this.artifacts.get(task.conversationId, task.taskId);
    if (artifact?.type !== 'task' || artifact.projectName !== project) {
      return { ok: false, error: `Unknown task "${task.taskId}" of project "${project}"` };
    }
    if (!(await this.hasFolder(task.conversationId, task.taskId))) {
      return { ok: false, error: `Task "${task.taskId}" has no folder yet: an agent creates it when it starts working on the task` };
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
