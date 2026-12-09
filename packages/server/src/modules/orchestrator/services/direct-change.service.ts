import { Inject, Injectable } from '@nestjs/common';

import { SYSTEM_ACTOR } from '../../artifacts/constants/artifact-catalog.constant.js';
import { IArtifactsPort } from '../../artifacts/ports/artifacts.port.js';
import { IPreviewReloadNotifierPort } from '../../preview/ports/preview-reload-notifier.port.js';
import { IProjectGitPort } from '../../workspace/ports/project-git.port.js';
import type { DelegationEnd } from '../models/delegation-control.model.js';
import { IAgentRegistryPort } from '../ports/agent-registry.port.js';
import { checkDirectChangeGitState } from '../utils/direct-change-git.util.js';


export type DirectChangeIssue =
  | { readonly kind: 'uncommitted_changes'; readonly projectName: string }
  | { readonly kind: 'wrong_branch'; readonly projectName: string; readonly expectedBranch: string; readonly actualBranch: string | null }
  | { readonly kind: 'git_error'; readonly projectName: string; readonly message: string }
  | { readonly kind: 'git_missing'; readonly projectName: string }
  | { readonly kind: 'commits_remaining'; readonly projectName: string };

export type DirectChangeStart = {
  readonly projectName: string;
  readonly conversationId: string;
  readonly taskId: string;
  readonly role: string;
  readonly branch: string;
  readonly baseHead: string;
};

export type DirectChangePreflightResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

export type DirectChangeBeginResult =
  | { readonly ok: true; readonly start: DirectChangeStart }
  | { readonly ok: false; readonly reason: string };

export type DirectChangeEndResult = {
  readonly issue?: DirectChangeIssue;
  readonly effectiveVerdict?: string;
};

type ReadyGitCheck =
  | { readonly ok: true; readonly branch: string; readonly head: string }
  | { readonly ok: false; readonly reason: string };

@Injectable()
export class DirectChangeService {
  constructor(
    @Inject(IArtifactsPort) private readonly artifacts: IArtifactsPort,
    @Inject(IProjectGitPort) private readonly projectGit: IProjectGitPort,
    @Inject(IAgentRegistryPort) private readonly agentRegistry: IAgentRegistryPort,
    @Inject(IPreviewReloadNotifierPort) private readonly previewReload: IPreviewReloadNotifierPort,
  ) {}

  async preflight(conversationId: string, taskId: string, projectName: string): Promise<DirectChangePreflightResult> {
    const check = await this.checkGitState(conversationId, taskId, projectName);
    if (!check.ok) {
      return check;
    }
    const holder = await this.artifacts.findDirectProjectClaim(projectName);
    if (holder && (holder.conversationId !== conversationId || holder.taskId !== taskId)) {
      return { ok: false, reason: this.claimConflictReason(holder.taskId, projectName, taskId) };
    }
    return { ok: true };
  }

  async begin(conversationId: string, taskId: string, projectName: string, role: string): Promise<DirectChangeBeginResult> {
    const check = await this.checkGitState(conversationId, taskId, projectName);
    if (!check.ok) {
      return check;
    }

    const claimed = await this.artifacts.claimDirectProject(conversationId, taskId, projectName, check.head);
    if (!claimed.ok) {
      return { ok: false, reason: this.claimConflictReason(claimed.holder.taskId, projectName, taskId) };
    }

    return {
      ok: true,
      start: {
        projectName,
        conversationId,
        taskId,
        role,
        branch: check.branch,
        baseHead: claimed.claim.baseHead,
      },
    };
  }

  async settle(
    start: DirectChangeStart,
    { outcome, rawVerdict }: { readonly outcome: DelegationEnd; readonly rawVerdict?: string },
  ): Promise<DirectChangeEndResult> {
    const { projectName, conversationId, taskId, role, branch, baseHead } = start;
    const flow = this.agentRegistry.getDelegationContract(role).directStatusFlow;
    const incompleteVerdict = flow?.incomplete;
    const doneVerdict = flow
      ? Object.entries(flow.verdicts).find(([, status]) => status === 'done')?.[0]
      : undefined;
    const retreatVerdicts = new Set(
      flow
        ? Object.entries(flow.verdicts)
          .filter(([verdict, status]) => status !== 'done' && verdict !== incompleteVerdict)
          .map(([verdict]) => verdict)
        : [],
    );

    const state = await this.projectGit.inspect(projectName);
    let issue: DirectChangeIssue | undefined;
    if (state.kind === 'git_missing') {
      issue = { kind: 'git_missing', projectName };
    } else if (state.kind !== 'ready' || state.branch !== branch) {
      issue = { kind: 'wrong_branch', projectName, expectedBranch: branch, actualBranch: state.kind === 'ready' ? state.branch : null };
    }

    let directCommits: readonly string[] = (await this.artifacts.get(conversationId, taskId))?.directCommits ?? [];
    try {
      const commitsRecorded = await this.projectGit.listCommitsSince(projectName, baseHead);
      if (commitsRecorded.length > 0) {
        directCommits = [...new Set([...directCommits, ...commitsRecorded])];
        await this.artifacts.update(conversationId, taskId, { directCommits }, SYSTEM_ACTOR);
      }
    } catch (error) {
      if (!issue) {
        issue = { kind: 'git_error', projectName, message: error instanceof Error ? error.message : String(error) };
      }
    }

    if (!issue && state.kind === 'ready' && state.dirty) {
      issue = { kind: 'uncommitted_changes', projectName };
    }
    if (!issue && outcome === 'finished' && rawVerdict && retreatVerdicts.has(rawVerdict) && directCommits.length > 0) {
      issue = { kind: 'commits_remaining', projectName };
    }

    if (issue) {
      return { issue, ...(incompleteVerdict ? { effectiveVerdict: incompleteVerdict } : {}) };
    }
    if (outcome === 'finished' && rawVerdict && (rawVerdict === doneVerdict || retreatVerdicts.has(rawVerdict))) {
      await this.artifacts.update(conversationId, taskId, { directClaim: null }, SYSTEM_ACTOR);
      if (rawVerdict === doneVerdict) {
        this.previewReload.notify({ project: projectName });
      }
      return { effectiveVerdict: rawVerdict };
    }
    return rawVerdict ? { effectiveVerdict: rawVerdict } : {};
  }

  private async checkGitState(conversationId: string, taskId: string, projectName: string): Promise<ReadyGitCheck> {
    const check = checkDirectChangeGitState(await this.projectGit.inspect(projectName), projectName, taskId, 'run as a direct change');
    if (!check.ok) {
      return check;
    }

    const artifact = await this.artifacts.get(conversationId, taskId);
    if (!artifact?.directClaim && check.dirty) {
      return { ok: false, reason: `Project folder "${projectName}" has uncommitted changes, so direct change ${taskId} cannot start there. Commit or discard those changes first.` };
    }
    return { ok: true, branch: check.branch, head: check.head };
  }

  private claimConflictReason(holderTaskId: string, projectName: string, taskId: string): string {
    return `Another direct change (${holderTaskId}) already holds project folder "${projectName}": only one direct change may run in a project folder at a time. Wait for it to finish or undo it before delegating ${taskId}.`;
  }
}
