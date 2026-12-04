import { Inject, Injectable, Logger } from '@nestjs/common';

import { SYSTEM_ACTOR } from '../../artifacts/constants/artifact-catalog.constant.js';
import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import { IProjectGitPort } from '../../workspace/ports/project-git.port.js';
import { ConversationRuntimeService } from '../services/conversation-runtime.service.js';
import { checkQuickProjectGitState } from '../utils/quick-lane-git.util.js';


export type UndoQuickTaskInput = {
  readonly conversationId: string;
  readonly taskId: string;
};

export type UndoQuickTaskResult =
  | {
    readonly ok: true;
    readonly projectName: string;
    readonly commitCount: number;
    readonly discardedChanges: boolean;
    readonly leftoverStash?: string;
  }
  | { readonly ok: false; readonly error: string };

@Injectable()
export class UndoQuickTaskUseCase {
  private readonly logger = new Logger(UndoQuickTaskUseCase.name);

  constructor(
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(IProjectGitPort) private readonly projectGit: IProjectGitPort,
    private readonly conversationRuntime: ConversationRuntimeService,
  ) {}

  async execute({ conversationId, taskId }: UndoQuickTaskInput): Promise<UndoQuickTaskResult> {
    const artifact = await this.artifacts.get(conversationId, taskId);
    if (!artifact) {
      return { ok: false, error: `Unknown artifact "${taskId}".` };
    }
    if (artifact.type !== 'task') {
      return { ok: false, error: `${taskId} is a ${artifact.type}, not a task.` };
    }
    if (artifact.lane !== 'quick') {
      return { ok: false, error: `${taskId} is not a quick task.` };
    }
    if (artifact.status === 'cancelled') {
      return { ok: false, error: `${taskId} is already cancelled.` };
    }
    if (!artifact.projectName) {
      return { ok: false, error: `${taskId} has no project.` };
    }
    const hadClaim = artifact.quickClaim !== null;
    if (!hadClaim && (artifact.status !== 'done' || artifact.quickCommits.length === 0)) {
      return { ok: false, error: `${taskId} has no recorded quick-lane work to undo.` };
    }

    const projectName = artifact.projectName;
    const running = this.conversationRuntime.findActiveProjectFolderDelegation(projectName);
    if (running) {
      return { ok: false, error: `Cannot undo ${taskId} while ${running.artifactId ?? running.role} is running in project "${projectName}".` };
    }

    const gitCheck = checkQuickProjectGitState(await this.projectGit.inspect(projectName), projectName, taskId, 'be undone');
    if (!gitCheck.ok) {
      return { ok: false, error: gitCheck.reason };
    }
    if (!hadClaim && gitCheck.dirty) {
      return { ok: false, error: `Project folder "${projectName}" has uncommitted changes. Commit or discard them before undoing ${taskId}.` };
    }

    const claimed = await this.artifacts.claimQuickProject(conversationId, taskId, projectName, gitCheck.head);
    if (!claimed.ok) {
      return { ok: false, error: `Cannot undo ${taskId} while ${claimed.holder.taskId} holds project folder "${projectName}".` };
    }

    const tookClaim = !claimed.alreadyHeld;
    let keepClaim = false;
    let stashSha: string | null = null;
    let revertedSucceeded = false;

    const restoreStash = async () => {
      if (!stashSha) {
        return;
      }
      const sha = stashSha;
      stashSha = null;
      try {
        await this.projectGit.stashPop(projectName, sha);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Failed to restore stash ${sha.slice(0, 7)} for ${taskId}: ${message}`);
      }
    };

    try {
      const pendingCommits: string[] = [];
      for (const commit of artifact.quickCommits) {
        if (!(await this.projectGit.isAncestor(projectName, commit))) {
          return { ok: false, error: `Cannot undo ${taskId}: commit ${commit.slice(0, 7)} is no longer on the current branch history.` };
        }
        if (await this.projectGit.isReverted(projectName, commit)) {
          continue;
        }
        if (await this.projectGit.isMergeCommit(projectName, commit)) {
          return { ok: false, error: `Cannot undo ${taskId} automatically because commit ${commit.slice(0, 7)} is a merge commit.` };
        }
        pendingCommits.push(commit);
      }

      if (gitCheck.dirty) {
        stashSha = await this.projectGit.stashPush(projectName, `arc-undo-${taskId}-${gitCheck.head.slice(0, 7)}-${Date.now()}`);
      }

      if (pendingCommits.length > 0) {
        const reverted = await this.projectGit.revertCommits(projectName, pendingCommits);
        if (!reverted.ok) {
          await restoreStash();
          return { ok: false, error: `Could not revert ${taskId} cleanly: ${reverted.error}` };
        }
      }

      revertedSucceeded = true;
      const updated = await this.artifacts.update(
        conversationId,
        taskId,
        { status: 'cancelled', quickCommits: [], quickClaim: null, note: 'reverted' },
        SYSTEM_ACTOR,
      );
      if (!updated.ok) {
        keepClaim = true;
        const stashNote = stashSha ? ` Uncommitted changes are preserved in git stash ${stashSha.slice(0, 7)}.` : '';
        return {
          ok: false,
          error: `The change for ${taskId} was undone in project "${projectName}", but the board could not be updated (${updated.error}). Retry undoing ${taskId} to finish updating the board.${stashNote}`,
        };
      }

      let leftoverStash: string | undefined;
      if (stashSha) {
        const sha = stashSha;
        stashSha = null;
        try {
          await this.projectGit.stashDrop(projectName, sha);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(`Failed to drop stash ${sha.slice(0, 7)} for ${taskId}: ${message}`);
          leftoverStash = sha;
        }
      }
      return {
        ok: true,
        projectName,
        commitCount: pendingCommits.length,
        discardedChanges: hadClaim && gitCheck.dirty,
        ...(leftoverStash ? { leftoverStash } : {}),
      };
    } catch (error) {
      if (!revertedSucceeded) {
        await restoreStash();
      }
      throw error;
    } finally {
      if (tookClaim && !keepClaim) {
        try {
          const current = await this.artifacts.get(conversationId, taskId);
          if (current !== undefined && current.quickClaim !== null) {
            await this.artifacts.update(conversationId, taskId, { quickClaim: null }, SYSTEM_ACTOR);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.warn(`Failed to release undo claim for ${taskId}: ${message}`);
        }
      }
    }
  }
}
