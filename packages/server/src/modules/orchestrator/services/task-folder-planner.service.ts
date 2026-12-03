import { Inject, Injectable } from '@nestjs/common';

import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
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
 * after it and shared by every role that takes it; a prototype of the designer has its own; work with no task shares
 * the folder of the conversation. A feature, a project that holds no repository and the roles that work in the
 * project folder have none.
 */
@Injectable()
export class TaskFolderPlannerService {
  constructor(
    @Inject(IAgentRegistryPort) private readonly agentRegistry: IAgentRegistryPort,
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort,
  ) {}

  async plan(conversationId: string, { delegateToRole, projectName, artifactId }: TaskFolderTarget): Promise<TaskFolderPlan | undefined> {
    const kind = this.agentRegistry.getDelegationContract(delegateToRole).worktree;
    if (!kind || !projectName) {
      return undefined;
    }
    const available = await this.taskFolders.listRepositories(projectName);
    const artifact = artifactId ? await this.artifacts.get(conversationId, artifactId) : undefined;
    if (available.length === 0 || (artifactId && artifact?.type !== 'task')) {
      return undefined;
    }
    const touched = [...new Set(artifact?.pullRequests.map(link => link.repository))].filter(repository => available.includes(repository));
    const repositories = touched.length > 0 ? { repositories: touched } : {};
    const plan = (name: string, branch: string, recordsBranch: boolean): TaskFolderPlan => ({
      request: { conversationId, name, projectName, branch, ...repositories },
      path: this.taskFolders.resolvePath(conversationId, name),
      recordsBranch,
    });
    if (!artifact) {
      return plan('conversation', `arc/${conversationId}`, false);
    }
    if (kind === 'design') {
      return plan(`${artifact.id}-design`, buildBranchName('design', conversationId, artifact.id, artifact.title), false);
    }
    const branch = artifact.branch ?? buildBranchName('feat', conversationId, artifact.id, artifact.title);
    return plan(artifact.id, branch, artifact.branch !== branch);
  }
}
