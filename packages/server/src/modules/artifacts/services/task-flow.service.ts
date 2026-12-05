import { Inject, Injectable } from '@nestjs/common';

import { ITaskFoldersPort } from '../../workspace/ports/task-folders.port.js';
import type { Artifact } from '../models/artifact.model.js';


/** `direct`: a Developer-only change in the project folder; `full`: the task's own folder, review, QA and merge. */
export type TaskFlow = 'direct' | 'full';

/** How each task of a board runs, by id; a feature or a task missing from it runs `full`. */
export type TaskFlows = ReadonlyMap<string, TaskFlow>;

type FlowSubject = Pick<Artifact, 'id' | 'type' | 'parentId' | 'projectName' | 'branch' | 'pullRequests'>;

/**
 * The one place that decides how a task runs: a direct change is a standalone task (no parent feature) with a project
 * and, from before standalone tasks stopped taking them, no branch, pull request or task folder. Only a task in the
 * full flow takes a branch or a pull request. Callers resolve it once per run and carry the answer.
 */
@Injectable()
export class TaskFlowService {
  constructor(@Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort) {}

  async flowOf(conversationId: string, artifact: FlowSubject): Promise<TaskFlow> {
    const standalone = artifact.type === 'task'
      && artifact.parentId === null
      && artifact.projectName !== null
      && artifact.branch === null
      && artifact.pullRequests.length === 0;
    if (!standalone) {
      return 'full';
    }
    return await this.taskFolders.exists(conversationId, artifact.id) ? 'full' : 'direct';
  }

  async flowsOf(conversationId: string, artifacts: readonly Artifact[]): Promise<TaskFlows> {
    return new Map(await Promise.all(artifacts.map(async artifact => [artifact.id, await this.flowOf(conversationId, artifact)] as const)));
  }
}
