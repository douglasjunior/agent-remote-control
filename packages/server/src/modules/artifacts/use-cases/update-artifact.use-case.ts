import type { CodedText } from '@agent-remote-control/protocol/message-text';
import { type Failure, failureOf, type MessageCode, messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IWorkspacePort } from '../../workspace/ports/workspace.port.js';
import { DEFAULT_PULL_REQUEST_REPOSITORY, REFINEMENT_KINDS } from '../constants/artifact-catalog.constant.js';
import type {
  Artifact,
  ArtifactActor,
  ArtifactChanges,
  ArtifactFieldChange,
  ArtifactOutcome,
  ArtifactSections,
  PullRequestInput,
  PullRequestLink,
  SectionChange,
} from '../models/artifact.model.js';
import { type ArtifactTransaction, IArtifactStorePort } from '../ports/artifact-store.port.js';
import { ArtifactDerivationService } from '../services/artifact-derivation.service.js';
import { ArtifactEventsService } from '../services/artifact-events.service.js';
import { ArtifactHistoryService } from '../services/artifact-history.service.js';
import { ArtifactRulesService } from '../services/artifact-rules.service.js';
import { type TaskFlow, TaskFlowService } from '../services/task-flow.service.js';


type Draft = { -readonly [K in keyof Artifact]: Artifact[K] };

const NONE = 'none';

type UpdateOutcome = ArtifactOutcome & { readonly changed?: boolean; readonly derived?: readonly Artifact[] };

/**
 * Applies the changes all together or none of them; a change that sets what is already there is not recorded. A task
 * that changes also settles the statuses the board derives from it (see `ArtifactDerivationService`).
 */
@Injectable()
export class UpdateArtifactUseCase {
  constructor(
    @Inject(IArtifactStorePort) private readonly store: IArtifactStorePort,
    @Inject(IWorkspacePort) private readonly workspace: IWorkspacePort,
    private readonly rules: ArtifactRulesService,
    private readonly history: ArtifactHistoryService,
    private readonly events: ArtifactEventsService,
    private readonly derivation: ArtifactDerivationService,
    private readonly taskFlow: TaskFlowService,
  ) {}

  async execute(conversationId: string, id: string, changes: ArtifactChanges, actor: ArtifactActor): Promise<ArtifactOutcome & { readonly changed?: boolean }> {
    const folders = changes.projectName === undefined && changes.projectNames === undefined ? [] : await this.workspace.listProjectFolders();
    const gitFlow = await this.flowOfGitRecords(conversationId, id, changes);
    const outcome = await this.store.transaction(conversationId, (transaction): UpdateOutcome => {
      const current = transaction.find(id);
      if (!current) {
        return { ok: false as const, ...failureOf('artifact.unknown', { id }) };
      }
      const draft: Draft = { ...current };
      const recorded: ArtifactFieldChange[] = [];
      const failure = this.applyFields(transaction, draft, changes, recorded, folders, actor, gitFlow)
        ?? this.applyPullRequests(draft, changes.pullRequests ?? [], recorded, gitFlow);
      this.applySections(draft, changes.sections ?? [], recorded);
      if (failure) {
        return { ok: false as const, ...failure };
      }
      if (recorded.length === 0) {
        return { ok: true as const, artifact: current, changed: false };
      }
      const artifact: Artifact = {
        ...draft,
        updatedAt: this.history.now(),
        history: [
          ...current.history,
          this.history.event(actor, 'updated', this.summarize(recorded), { changes: recorded, text: changes.note?.trim() }),
        ],
      };
      transaction.save(artifact);
      const settled = this.derivation.settleTask(transaction, artifact, current.parentId);
      return { ok: true as const, artifact: settled.artifact, changed: true, derived: settled.derived };
    });
    if (!outcome.ok) {
      return outcome;
    }
    const { derived = [], ...result } = outcome;
    if (result.changed) {
      this.events.publish([result.artifact, ...derived].map(artifact => ({ kind: 'saved', conversationId, artifact })));
    }
    return result;
  }

  /** The flow the task will have once the change is applied, asked only when the change records a branch or a pull request. */
  private async flowOfGitRecords(conversationId: string, id: string, changes: ArtifactChanges): Promise<TaskFlow | undefined> {
    if (changes.branch === undefined && !changes.pullRequests?.length) {
      return undefined;
    }
    const current = await this.store.find(conversationId, id);
    return current ? this.taskFlow.flowOf(conversationId, { ...current, parentId: changes.parentId === undefined ? current.parentId : changes.parentId }) : undefined;
  }

  private applyFields(
    transaction: ArtifactTransaction,
    draft: Draft,
    changes: ArtifactChanges,
    recorded: ArtifactFieldChange[],
    folders: readonly string[],
    actor: ArtifactActor,
    gitFlow: TaskFlow | undefined,
  ): Failure | undefined {
    const originalParentId = draft.parentId;
    if (changes.directClaim !== undefined) {
      if (actor.kind !== 'system') {
        return failureOf('artifact.claimOnlyServer');
      }
      const currentHead = draft.directClaim?.baseHead ?? NONE;
      const nextHead = changes.directClaim?.baseHead ?? NONE;
      if (currentHead !== nextHead) {
        recorded.push({ field: 'direct_claim', from: currentHead, to: nextHead });
        draft.directClaim = changes.directClaim;
      }
    }
    if (changes.title !== undefined && changes.title.trim() !== draft.title) {
      const title = changes.title.trim();
      const error = this.rules.checkTitle(title);
      if (error) {
        return error;
      }
      recorded.push({ field: 'title', from: draft.title, to: title });
      draft.title = title;
    }
    if (changes.status !== undefined && changes.status !== draft.status) {
      if (draft.directClaim !== null) {
        if (actor.kind === 'user') {
          recorded.push({ field: 'direct_claim', from: draft.directClaim.baseHead, to: NONE });
          draft.directClaim = null;
        } else if (actor.kind !== 'system') {
          return this.claimGateError(draft, 'status');
        }
      }
      recorded.push({ field: 'status', from: draft.status, to: changes.status });
      draft.status = changes.status;
    }
    if (changes.parentId !== undefined && changes.parentId !== draft.parentId) {
      if (draft.assignee !== null) {
        return failureOf('artifact.moveWhileHeld', { id: draft.id, roleName: draft.assignee.roleName });
      }
      if (draft.directClaim !== null) {
        if (actor.kind === 'user') {
          recorded.push({ field: 'direct_claim', from: draft.directClaim.baseHead, to: NONE });
          draft.directClaim = null;
        } else {
          return this.claimGateError(draft, 'parent');
        }
      }
      const error = this.rules.checkParent(transaction, draft.type, changes.parentId)
        ?? (draft.type === 'task' && changes.parentId === null ? this.rules.checkLeavingFeature(draft) : undefined);
      if (error) {
        return error;
      }
      recorded.push({ field: 'parent', from: draft.parentId ?? NONE, to: changes.parentId ?? NONE });
      draft.parentId = changes.parentId;
    }
    const projectsError = this.applyProjects(transaction, draft, changes, recorded, folders);
    if (projectsError) {
      return projectsError;
    }
    const moved = draft.parentId !== originalParentId;
    if (changes.dependsOn !== undefined || moved) {
      const dependsOn = [...new Set(changes.dependsOn ?? draft.dependsOn)];
      const error = this.rules.checkDependencies(transaction, draft, dependsOn)
        ?? (moved ? this.rules.checkDependents(transaction, draft) : undefined);
      if (error) {
        return error;
      }
      if (dependsOn.join(',') !== draft.dependsOn.join(',')) {
        recorded.push({ field: 'depends_on', from: draft.dependsOn.join(', ') || NONE, to: dependsOn.join(', ') || NONE });
        draft.dependsOn = dependsOn;
      }
    }
    for (const kind of REFINEMENT_KINDS) {
      const state = changes.refinement?.[kind];
      if (state !== undefined && state !== draft.refinement[kind]) {
        recorded.push({ field: `${kind}_refinement`, from: draft.refinement[kind], to: state });
        draft.refinement = { ...draft.refinement, [kind]: state };
      }
    }
    if (changes.branch !== undefined) {
      const branch = changes.branch?.trim() || null;
      if (branch !== draft.branch) {
        const error = branch === null || !gitFlow ? undefined : this.rules.checkGitRecordAllowed(draft.id, gitFlow);
        if (error) {
          return error;
        }
        recorded.push({ field: 'branch', from: draft.branch ?? NONE, to: branch ?? NONE });
        draft.branch = branch;
      }
    }
    if (changes.directCommits !== undefined) {
      const commits = [...new Set(changes.directCommits)];
      if (commits.join(',') !== draft.directCommits.join(',')) {
        recorded.push({ field: 'direct_commits', from: draft.directCommits.join(', ') || NONE, to: commits.join(', ') || NONE });
        draft.directCommits = commits;
      }
    }
    return undefined;
  }

  /**
   * A feature links a list of projects and a task works in one of its feature's: the projects of a feature cannot leave
   * out one its tasks work in, and a task that changes project or feature stays within its feature's projects.
   */
  private applyProjects(
    transaction: ArtifactTransaction,
    draft: Draft,
    changes: ArtifactChanges,
    recorded: ArtifactFieldChange[],
    folders: readonly string[],
  ): Failure | undefined {
    if (draft.type === 'feature') {
      if (changes.projectName !== undefined) {
        return failureOf('artifact.featureNeedsProjects', { id: draft.id });
      }
      const requested = changes.projectNames && [...new Set(changes.projectNames.map(name => name.trim()))];
      if (requested && requested.join(',') !== draft.projectNames.join(',')) {
        const error = this.rules.checkFeatureProjects(transaction, draft, requested, folders);
        if (error) {
          return error;
        }
        recorded.push({ field: 'projects', from: draft.projectNames.join(', '), to: requested.join(', ') });
        draft.projectNames = requested;
      }
      return undefined;
    }
    if (changes.projectNames !== undefined) {
      return failureOf('artifact.taskNeedsProject', { id: draft.id });
    }
    const projectName = changes.projectName?.trim();
    if (projectName !== undefined && projectName !== draft.projectName) {
      if (draft.directClaim !== null) {
        return this.claimGateError(draft, 'project');
      }
      const error = this.rules.checkProject(projectName, folders);
      if (error) {
        return error;
      }
      recorded.push({ field: 'project', from: draft.projectName ?? NONE, to: projectName });
      draft.projectName = projectName;
      draft.projectNames = [projectName];
    }
    return changes.parentId !== undefined || projectName !== undefined
      ? this.rules.checkProjectOfFeature(draft.parentId ? transaction.find(draft.parentId) : undefined, draft.projectName!)
      : undefined;
  }

  private claimGateError(draft: Draft, field: 'status' | 'parent' | 'project'): Failure {
    return failureOf('artifact.claimHeld', { field, id: draft.id, project: draft.projectName ?? '' });
  }

  private applySections(draft: Draft, changes: readonly SectionChange[], recorded: ArtifactFieldChange[]): void {
    const sections: Partial<Record<keyof ArtifactSections, string>> = { ...draft.sections };
    for (const { section, content, mode } of changes) {
      const existing = sections[section] ?? '';
      const text = content.trim();
      const next = mode === 'append' ? [existing, text].filter(Boolean).join('\n\n') : text;
      if (next === existing) {
        continue;
      }
      if (next) {
        sections[section] = next;
      } else {
        delete sections[section];
      }
      recorded.push({ field: `section:${section}`, to: !next ? 'cleared' : mode === 'append' && existing ? 'appended' : 'replaced' });
    }
    draft.sections = sections;
  }

  private applyPullRequests(draft: Draft, links: readonly PullRequestInput[], recorded: ArtifactFieldChange[], gitFlow: TaskFlow | undefined): Failure | undefined {
    const pullRequests: PullRequestLink[] = [...draft.pullRequests];
    for (const link of links) {
      const url = link.url.trim();
      const error = this.rules.checkPullRequestUrl(url);
      if (error) {
        return error;
      }
      const index = pullRequests.findIndex(existing => existing.url === url);
      const previous = index >= 0 ? pullRequests[index] : undefined;
      const repository = link.repository === undefined ? previous?.repository ?? DEFAULT_PULL_REQUEST_REPOSITORY : this.repositoryPath(link.repository);
      const repositoryError = this.rules.checkPullRequestRepository(repository);
      if (repositoryError) {
        return repositoryError;
      }
      const title = link.title?.trim() || previous?.title;
      const updated: PullRequestLink = {
        url,
        ...(title ? { title } : {}),
        repository,
        state: link.state ?? previous?.state ?? 'open',
        addedAt: previous?.addedAt ?? this.history.now(),
      };
      if (!previous && gitFlow) {
        const standaloneError = this.rules.checkGitRecordAllowed(draft.id, gitFlow);
        if (standaloneError) {
          return standaloneError;
        }
      }
      if (previous && previous.state === updated.state && previous.title === updated.title && previous.repository === updated.repository) {
        continue;
      }
      if (previous) {
        pullRequests[index] = updated;
      } else {
        pullRequests.push(updated);
      }
      recorded.push({
        field: 'pull_request',
        ...(previous ? { from: previous.state } : {}),
        to: `${url} (${updated.state}${repository === DEFAULT_PULL_REQUEST_REPOSITORY ? '' : `, ${repository}`})`,
      });
    }
    draft.pullRequests = pullRequests;
    return undefined;
  }

  /** `./api/` and `api` name the same repository; an empty path is the project folder itself. */
  private repositoryPath(repository: string): string {
    return repository.trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/\/+$/, '') || DEFAULT_PULL_REQUEST_REPOSITORY;
  }

  private summarize(changes: readonly ArtifactFieldChange[]): CodedText<MessageCode> {
    const status = changes.find(change => change.field === 'status');
    const fields = [...new Set(changes.map(change => change.field.replace(/^section:/, '').replace(/_/g, ' ')))];
    if (!status) {
      return messageOf('artifact.history.updated', { fields: fields.join(', ') });
    }
    const transition = { from: status.from ?? '', to: status.to ?? '' };
    return fields.length > 1
      ? messageOf('artifact.history.statusChangedAnd', { ...transition, fields: fields.filter(field => field !== 'status').join(', ') })
      : messageOf('artifact.history.statusChanged', transition);
  }
}
