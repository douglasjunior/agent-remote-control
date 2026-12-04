import { Inject, Injectable } from '@nestjs/common';

import { ITaskFoldersPort } from '../../workspace/ports/task-folders.port.js';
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
    @Inject(ITaskFoldersPort) private readonly taskFolders: ITaskFoldersPort,
    private readonly rules: ArtifactRulesService,
    private readonly history: ArtifactHistoryService,
    private readonly events: ArtifactEventsService,
    private readonly derivation: ArtifactDerivationService,
  ) {}

  async execute(conversationId: string, id: string, changes: ArtifactChanges, actor: ArtifactActor): Promise<ArtifactOutcome & { readonly changed?: boolean }> {
    const folders = changes.projectName === undefined && changes.projectNames === undefined ? [] : await this.workspace.listProjectFolders();
    const hasTaskFolder = changes.lane === 'quick' ? await this.taskFolders.exists(conversationId, id) : false;
    const outcome = await this.store.transaction(conversationId, (transaction): UpdateOutcome => {
      const current = transaction.find(id);
      if (!current) {
        return { ok: false as const, error: `Unknown artifact "${id}".` };
      }
      const draft: Draft = { ...current };
      const recorded: ArtifactFieldChange[] = [];
      const error = this.applyFields(transaction, draft, changes, recorded, folders, hasTaskFolder, actor)
        ?? this.applyPullRequests(draft, changes.pullRequests ?? [], recorded);
      this.applySections(draft, changes.sections ?? [], recorded);
      if (error) {
        return { ok: false as const, error };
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

  private applyFields(
    transaction: ArtifactTransaction,
    draft: Draft,
    changes: ArtifactChanges,
    recorded: ArtifactFieldChange[],
    folders: readonly string[],
    hasTaskFolder: boolean,
    actor: ArtifactActor,
  ): string | undefined {
    const originalParentId = draft.parentId;
    if (changes.quickClaim !== undefined) {
      if (actor.kind !== 'system') {
        return 'Only the server can change a quick-lane project claim directly.';
      }
      const currentHead = draft.quickClaim?.baseHead ?? NONE;
      const nextHead = changes.quickClaim?.baseHead ?? NONE;
      if (currentHead !== nextHead) {
        recorded.push({ field: 'quick_claim', from: currentHead, to: nextHead });
        draft.quickClaim = changes.quickClaim;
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
      if (draft.quickClaim !== null) {
        if (actor.kind === 'user') {
          recorded.push({ field: 'quick_claim', from: draft.quickClaim.baseHead, to: NONE });
          draft.quickClaim = null;
        } else if (actor.kind !== 'system') {
          return this.claimGateError(draft, 'status');
        }
      }
      recorded.push({ field: 'status', from: draft.status, to: changes.status });
      draft.status = changes.status;
    }
    if (changes.lane !== undefined) {
      if (draft.type !== 'task') {
        return 'Only tasks have a lane.';
      }
      if (changes.lane !== draft.lane) {
        if (draft.quickClaim !== null) {
          if (actor.kind === 'user') {
            recorded.push({ field: 'quick_claim', from: draft.quickClaim.baseHead, to: NONE });
            draft.quickClaim = null;
          } else {
            return this.claimGateError(draft, 'lane');
          }
        }
        if (draft.assignee !== null) {
          return 'Cannot change the lane while an agent is working on the task.';
        }
        if (changes.lane === 'quick') {
          if (draft.status !== 'backlog' && draft.status !== 'ready') {
            return 'A task can switch to the quick lane only while it is in backlog or ready.';
          }
          if (draft.branch !== null || draft.pullRequests.length > 0 || hasTaskFolder) {
            return 'Cannot switch to the quick lane: this task already has a branch, pull request, or task folder.';
          }
        } else {
          if (draft.status === 'in_progress') {
            return 'Cannot change the lane while the task is in progress.';
          }
          if (draft.quickCommits.length > 0) {
            return 'Cannot switch to the full lane: this quick task already has recorded commits.';
          }
        }
        recorded.push({ field: 'lane', from: draft.lane, to: changes.lane });
        draft.lane = changes.lane;
      }
    }
    if (changes.parentId !== undefined && changes.parentId !== draft.parentId) {
      const error = this.rules.checkParent(transaction, draft.type, changes.parentId);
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
        recorded.push({ field: 'branch', from: draft.branch ?? NONE, to: branch ?? NONE });
        draft.branch = branch;
      }
    }
    if (changes.quickCommits !== undefined) {
      const commits = [...new Set(changes.quickCommits)];
      if (commits.join(',') !== draft.quickCommits.join(',')) {
        recorded.push({ field: 'quick_commits', from: draft.quickCommits.join(', ') || NONE, to: commits.join(', ') || NONE });
        draft.quickCommits = commits;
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
  ): string | undefined {
    if (draft.type === 'feature') {
      if (changes.projectName !== undefined) {
        return `${draft.id} is a feature, which links a list of projects: set its projects, not a single project.`;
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
      return `${draft.id} is a task, which works in one project: set its project, not a list of projects.`;
    }
    const projectName = changes.projectName?.trim();
    if (projectName !== undefined && projectName !== draft.projectName) {
      if (draft.quickClaim !== null) {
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

  private claimGateError(draft: Draft, field: 'status' | 'lane' | 'project'): string {
    return `Cannot change the ${field} of ${draft.id} while it holds project folder "${draft.projectName}": send it back to the Developer or undo it.`;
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

  private applyPullRequests(draft: Draft, links: readonly PullRequestInput[], recorded: ArtifactFieldChange[]): string | undefined {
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

  private summarize(changes: readonly ArtifactFieldChange[]): string {
    const status = changes.find(change => change.field === 'status');
    const fields = [...new Set(changes.map(change => change.field.replace(/^section:/, '').replace(/_/g, ' ')))];
    return status
      ? `Status ${status.from} → ${status.to}${fields.length > 1 ? `; updated ${fields.filter(field => field !== 'status').join(', ')}` : ''}`
      : `Updated ${fields.join(', ')}`;
  }
}
