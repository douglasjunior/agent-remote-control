import { Inject, Injectable } from '@nestjs/common';

import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import { TaskFlowService } from '../../artifacts/services/task-flow.service.js';
import { ITaskFoldersPort } from '../../workspace/ports/task-folders.port.js';
import type { TaskFolderPlan } from '../models/task-folder-plan.model.js';
import { IAgentRegistryPort } from '../ports/agent-registry.port.js';
import { buildBranchName } from '../utils/task-branch.util.js';


/** What a delegation needs to find its task folder. */
export type TaskFolderTarget = {
  readonly delegateToRole: string;
  readonly projectName?: string;
  readonly artifactId?: string;
};

/**
 * Decides which task folder, on which branch, an agent that works in a worktree runs in. A task has one folder, named
 * after it and shared by every role that takes it. A feature, a project that holds no repository and the roles that work
 * in the project folder have none.
 */
@Injectable()
export class TaskFolderPlannerService {
  constructor(
    @Inject(IAgentRegistryPort) private readonly agentRegistry: IAgentRegistryPort,
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort,
    private readonly taskFlow: TaskFlowService,
  ) {}

  async plan(conversationId: string, { delegateToRole, projectName, artifactId }: TaskFolderTarget): Promise<TaskFolderPlan | undefined> {
    if (!this.agentRegistry.getDelegationContract(delegateToRole).worktree || !projectName || !artifactId) {
      return undefined;
    }
    const available = await this.taskFolders.listRepositories(projectName);
    const artifact = await this.artifacts.get(conversationId, artifactId);
    if (available.length === 0 || artifact?.type !== 'task' || await this.taskFlow.flowOf(conversationId, artifact) === 'direct') {
      return undefined;
    }
    const touched = [...new Set(artifact.pullRequests.map(link => link.repository))].filter(repository => available.includes(repository));
    const branch = artifact.branch ?? buildBranchName(conversationId, artifact.id, artifact.title);
    return {
      request: { conversationId, name: artifact.id, projectName, branch, ...(touched.length > 0 ? { repositories: touched } : {}) },
      path: this.taskFolders.resolvePath(conversationId, artifact.id),
      recordsBranch: artifact.branch !== branch,
    };
  }
}
