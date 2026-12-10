import type { ArtifactSummary } from '@agent-remote-control/protocol/artifact';
import { useEffect, useMemo, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';

import type { PreviewTarget } from './preview-view.js';
import { usePreviewTasks } from './use-preview.js';


const TARGET_KEY_PREFIX = 'arc.previewTarget.';
const TASK_SEPARATOR = '#';

function targetKey(conversationId: string): string {
  return `${TARGET_KEY_PREFIX}${conversationId}`;
}

export function previewTargetValue(target: PreviewTarget): string {
  return target.task ? `${target.project}${TASK_SEPARATOR}${target.task.taskId}` : target.project;
}

function readTarget(conversationId: string): string {
  try {
    return localStorage.getItem(targetKey(conversationId)) ?? '';
  } catch {
    return '';
  }
}

export function rememberPreviewTarget(conversationId: string, value: string): void {
  try {
    localStorage.setItem(targetKey(conversationId), value);
  } catch {
    // Storage can be blocked; the choice then lasts until reload.
  }
}

/**
 * Picks the conversation's own project from its board when nothing is remembered yet: a task's project, or a feature
 * with exactly one project. Returns `null` when the board has no single project yet.
 */
export function defaultConversationProject(artifacts: readonly ArtifactSummary[], projects: readonly string[]): string | null {
  for (const artifact of artifacts) {
    if (artifact.type === 'task' && artifact.projectName !== null && projects.includes(artifact.projectName)) {
      return artifact.projectName;
    }
  }
  for (const artifact of artifacts) {
    if (artifact.type === 'feature' && artifact.projectNames.length === 1 && projects.includes(artifact.projectNames[0])) {
      return artifact.projectNames[0];
    }
  }
  return null;
}

/**
 * The remembered choice, or what replaces it once it is no longer valid: the project of a task folder that is gone, else
 * the conversation's own project, else `null`.
 */
function resolveChoice(stored: string, choices: readonly TargetChoice[], defaultProject: string | null): TargetChoice | null {
  const project = stored.split(TASK_SEPARATOR)[0];
  return choices.find(candidate => candidate.value === stored)
    ?? choices.find(candidate => candidate.value === project)
    ?? (defaultProject === null ? undefined : choices.find(candidate => candidate.value === defaultProject))
    ?? null;
}

/** A task of the conversation's board a preview may show once it has a folder. */
export type PreviewTaskOption = { readonly id: string; readonly title: string; readonly projectName: string };

/** `label` names the target in full; `name` is what the select lists, in the `group` the target belongs to. */
export type TargetChoice = {
  readonly value: string;
  readonly label: string;
  readonly name: string;
  readonly group: 'project' | 'task';
  readonly target: PreviewTarget;
};

/**
 * What a preview can show in a conversation: every project folder, then the tasks whose folder exists. The choice is
 * remembered per conversation; without one, the conversation's own project is taken, or `null` when it has none.
 */
export function useTargetChoices(
  conversationId: string,
  projects: readonly string[],
  tasks: readonly PreviewTaskOption[],
  defaultProject: string | null = null,
  active = true,
) {
  const { connection } = useConnection();
  const [stored, setStored] = useState(() => readTarget(conversationId));

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.focus' && event.conversationId === conversationId) {
      const value = previewTargetValue(event.target);
      setStored(value);
    }
  }), [connection, conversationId]);

  const { taskIds: folderTaskIds, loaded: tasksLoaded } = usePreviewTasks(conversationId, active);
  const choices = useMemo<readonly TargetChoice[]>(() => [
    ...projects.map(project => ({ value: project, label: project, name: project, group: 'project' as const, target: { project } })),
    ...tasks
      .filter(task => folderTaskIds.includes(task.id) && projects.includes(task.projectName))
      .map(task => ({
        value: `${task.projectName}${TASK_SEPARATOR}${task.id}`,
        label: `${task.projectName} · ${task.id} ${task.title}`,
        name: `${task.id} ${task.title}`,
        group: 'task' as const,
        target: { project: task.projectName, task: { conversationId, taskId: task.id } },
      })),
  ], [projects, tasks, folderTaskIds, conversationId]);

  const choice = resolveChoice(stored, choices, defaultProject);

  const storedTaskId = stored.split(TASK_SEPARATOR)[1];
  if (tasksLoaded && storedTaskId !== undefined && !folderTaskIds.includes(storedTaskId) && choice !== null) {
    setStored(choice.value);
  }

  useEffect(() => {
    if (stored !== '') {
      rememberPreviewTarget(conversationId, stored);
    }
  }, [conversationId, stored]);

  const select = (value: string) => {
    setStored(value);
  };
  return { choices, choice, select };
}
