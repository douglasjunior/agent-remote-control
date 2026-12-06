import { type Failure, failureOf } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import { ACTIVE_TASK_STATUSES, ARTIFACT_PARENT_TYPES, CLOSED_ARTIFACT_STATUSES, REFINEMENT_KINDS } from '../constants/artifact-catalog.constant.js';
import type { Artifact, ArtifactRefinement, ArtifactStatus, ArtifactType } from '../models/artifact.model.js';
import type { ArtifactTransaction } from '../ports/artifact-store.port.js';

import type { TaskFlow } from './task-flow.service.js';


const MAX_TITLE_LENGTH = 200;
const PULL_REQUEST_URL = /^https?:\/\/\S+$/;

/** Where an artifact sits: what decides which artifacts it may depend on. */
export type ArtifactPlace = {
  readonly id?: string;
  readonly type: ArtifactType;
  readonly parentId: string | null;
};

/** The invariants of the board, checked against the transaction that is about to change it. Each check returns the failure, if any. */
@Injectable()
export class ArtifactRulesService {
  checkTitle(title: string): Failure | undefined {
    if (!title) {
      return failureOf('artifact.titleMissing');
    }
    return title.length > MAX_TITLE_LENGTH ? failureOf('artifact.titleTooLong', { max: MAX_TITLE_LENGTH }) : undefined;
  }

  /** Two levels only, a feature over its tasks, so a parent can never be its own descendant. */
  checkParent(transaction: ArtifactTransaction, type: ArtifactType, parentId: string | null): Failure | undefined {
    const allowed = ARTIFACT_PARENT_TYPES[type];
    if (parentId === null) {
      return undefined;
    }
    if (allowed.length === 0) {
      return failureOf('artifact.parentNotAllowed', { type });
    }
    const parent = transaction.find(parentId);
    if (!parent) {
      return failureOf('artifact.parentUnknown', { parentId });
    }
    return allowed.includes(parent.type)
      ? undefined
      : failureOf('artifact.parentWrongType', { type, allowed: allowed.join(' or '), parentId, parentType: parent.type });
  }

  /**
   * Dependencies order siblings: a feature depends on other features, and a task on the other tasks of its feature
   * (a standalone task, on other standalone tasks). Work across features is ordered by the features themselves.
   * `id` is absent for an artifact being created.
   */
  checkDependencies(transaction: ArtifactTransaction, artifact: ArtifactPlace, dependsOn: readonly string[]): Failure | undefined {
    const { id } = artifact;
    for (const dependency of dependsOn) {
      if (dependency === id) {
        return failureOf('artifact.dependsOnSelf', { id });
      }
      const target = transaction.find(dependency);
      if (!target) {
        return failureOf('artifact.dependencyUnknown', { dependency });
      }
      if (target.type !== artifact.type || target.parentId !== artifact.parentId) {
        return this.siblingRule(artifact, dependency);
      }
      if (id && this.reaches(transaction, dependency, id)) {
        return failureOf('artifact.dependencyCycle', { id, dependency });
      }
    }
    return undefined;
  }

  /** An artifact that moves to another feature must not leave behind the siblings that depend on it. */
  checkDependents(transaction: ArtifactTransaction, artifact: Required<ArtifactPlace>): Failure | undefined {
    const dependents = transaction.list()
      .filter(other => other.dependsOn.includes(artifact.id) && other.parentId !== artifact.parentId)
      .map(other => other.id);
    if (dependents.length === 0) {
      return undefined;
    }
    return failureOf(dependents.length === 1 ? 'artifact.dependentOne' : 'artifact.dependentMany', { dependents: dependents.join(', '), id: artifact.id });
  }

  /** `folders` are the project folders of the workspace root, the only values a project takes. */
  checkProject(projectName: string, folders: readonly string[]): Failure | undefined {
    if (!projectName) {
      return failureOf('artifact.projectMissing');
    }
    if (folders.includes(projectName)) {
      return undefined;
    }
    return folders.length > 0
      ? failureOf('artifact.projectUnknown', { project: projectName, folders: folders.join(', ') })
      : failureOf('artifact.projectUnknownNoFolders', { project: projectName });
  }

  /** A feature links at least one project, each an existing project folder. */
  checkProjects(projectNames: readonly string[], folders: readonly string[]): Failure | undefined {
    if (projectNames.length === 0) {
      return failureOf('artifact.featureProjectsMissing');
    }
    for (const projectName of projectNames) {
      const error = this.checkProject(projectName, folders);
      if (error) {
        return error;
      }
    }
    return undefined;
  }

  /** The project a task takes when it names none: its feature's, when that links only one. */
  defaultTaskProject(transaction: ArtifactTransaction, parentId: string | null): string | undefined {
    const projectNames = (parentId ? transaction.find(parentId) : undefined)?.projectNames;
    return projectNames?.length === 1 ? projectNames[0] : undefined;
  }

  /** A task works in one project, and under a feature one the feature links; a feature with several leaves the choice to the task. */
  checkTaskProject(transaction: ArtifactTransaction, parentId: string | null, projectName: string, folders: readonly string[]): Failure | undefined {
    const parent = parentId ? transaction.find(parentId) : undefined;
    if (!projectName && parent) {
      return failureOf('artifact.taskProjectChoose', { parentId: parent.id, projects: this.quoted(parent.projectNames) });
    }
    return this.checkProject(projectName, folders) ?? this.checkProjectOfFeature(parent, projectName);
  }

  /** The project of a task under `parent`, when it has one, is one of the parent's. */
  checkProjectOfFeature(parent: Artifact | undefined, projectName: string): Failure | undefined {
    return parent && !parent.projectNames.includes(projectName)
      ? failureOf('artifact.taskProjectNotInFeature', { project: projectName, parentId: parent.id, projects: this.quoted(parent.projectNames) })
      : undefined;
  }

  /** The new projects of a feature are valid and keep every project its tasks work in. */
  checkFeatureProjects(transaction: ArtifactTransaction, feature: Artifact, projectNames: readonly string[], folders: readonly string[]): Failure | undefined {
    const error = this.checkProjects(projectNames, folders);
    if (error) {
      return error;
    }
    const stranded = transaction.list().filter(task => task.parentId === feature.id && task.projectName !== null && !projectNames.includes(task.projectName));
    if (stranded.length === 0) {
      return undefined;
    }
    const used = [...new Set(stranded.map(task => task.projectName!))];
    return failureOf(used.length === 1 ? 'artifact.featureProjectsInUseOne' : 'artifact.featureProjectsInUseMany', { id: feature.id, projects: this.quoted(used), tasks: stranded.map(task => task.id).join(', ') });
  }

  /** A branch and pull requests belong to the full flow: a direct change is worked on the default branch. */
  checkGitRecordAllowed(id: string, flow: TaskFlow): Failure | undefined {
    return flow === 'direct'
      ? failureOf('artifact.gitRecordOfStandalone', { id })
      : undefined;
  }

  /** A task leaves its feature only before work starts, and without the branch or pull requests that belong to the feature. */
  checkLeavingFeature(task: Artifact): Failure | undefined {
    if (!['backlog', 'ready'].includes(task.status)) {
      return failureOf('artifact.leaveFeatureStatus', { id: task.id, status: task.status });
    }
    return task.branch !== null || task.pullRequests.length > 0
      ? failureOf('artifact.leaveFeatureGit', { id: task.id })
      : undefined;
  }

  checkPullRequestUrl(url: string): Failure | undefined {
    return PULL_REQUEST_URL.test(url) ? undefined : failureOf('artifact.pullRequestUrl', { url });
  }

  /** The repository is a path inside the project folder of the task, so it neither starts at the root nor climbs out. */
  checkPullRequestRepository(repository: string): Failure | undefined {
    const climbs = repository.split('/').includes('..');
    return repository.startsWith('/') || /^[a-z]:/i.test(repository) || climbs
      ? failureOf('artifact.pullRequestRepository', { repository })
      : undefined;
  }

  owesRefinement(refinement: ArtifactRefinement): boolean {
    return REFINEMENT_KINDS.some(kind => refinement[kind] === 'pending');
  }

  /**
   * A task is `ready` exactly when no refinement is pending: a `backlog` task that owes none becomes `ready`, and a
   * `ready` one that owes one goes back to the `backlog`. A refined task is parked with `blocked`, which is left alone.
   */
  derivedTaskStatus(task: Artifact): ArtifactStatus | undefined {
    if (task.type !== 'task') {
      return undefined;
    }
    const owes = this.owesRefinement(task.refinement);
    if (task.status === 'backlog' && !owes) {
      return 'ready';
    }
    return task.status === 'ready' && owes ? 'backlog' : undefined;
  }

  /**
   * A feature follows its tasks: `in_progress` while one is under way or done and another is still open, `done` once
   * every task is closed and one of them is done. `blocked`, `frozen` and `cancelled` are decisions of whoever set them,
   * and a feature without tasks has nothing to follow.
   */
  derivedFeatureStatus(feature: Artifact, tasks: readonly Artifact[]): ArtifactStatus | undefined {
    if (feature.type !== 'feature' || tasks.length === 0) {
      return undefined;
    }
    const allClosed = tasks.every(task => CLOSED_ARTIFACT_STATUSES.includes(task.status));
    if (allClosed) {
      return tasks.some(task => task.status === 'done') && ['backlog', 'ready', 'in_progress'].includes(feature.status) ? 'done' : undefined;
    }
    const underway = tasks.some(task => task.status === 'done' || ACTIVE_TASK_STATUSES.includes(task.status));
    return underway && ['backlog', 'ready', 'done'].includes(feature.status) ? 'in_progress' : undefined;
  }

  private quoted(names: readonly string[]): string {
    return names.map(name => `"${name}"`).join(', ');
  }

  private siblingRule({ type, parentId }: ArtifactPlace, dependency: string): Failure {
    if (type === 'feature') {
      return failureOf('artifact.dependencyOfFeature', { dependency });
    }
    return parentId ? failureOf('artifact.dependencyOfTask', { dependency, parentId }) : failureOf('artifact.dependencyOfStandalone', { dependency });
  }

  /** Whether `fromId` depends on `targetId`, directly or through other dependencies. */
  private reaches(transaction: ArtifactTransaction, fromId: string, targetId: string): boolean {
    const pending = [fromId];
    const seen = new Set<string>();
    while (pending.length > 0) {
      const current = pending.pop()!;
      if (current === targetId) {
        return true;
      }
      if (!seen.has(current)) {
        seen.add(current);
        pending.push(...transaction.find(current)?.dependsOn ?? []);
      }
    }
    return false;
  }
}
