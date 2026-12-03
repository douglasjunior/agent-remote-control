import { useMemo, useState } from 'react';

import { usePreviewTasks, type PreviewTarget } from './use-preview.js';


const TARGET_KEY = 'arc.previewTarget';
const TASK_SEPARATOR = '#';

function readTarget(): string {
  try {
    return localStorage.getItem(TARGET_KEY) ?? '';
  } catch {
    return '';
  }
}

function rememberTarget(value: string): void {
  try {
    localStorage.setItem(TARGET_KEY, value);
  } catch {
    // Storage can be blocked; the choice then lasts until reload.
  }
}

/** A task of the conversation's board a preview may show once it has a folder. */
export type PreviewTaskOption = { readonly id: string; readonly title: string; readonly projectName: string };

export type TargetChoice = { readonly value: string; readonly label: string; readonly target: PreviewTarget };

/**
 * What a preview can show in a conversation: every project folder, then the tasks whose folder exists. The choice is
 * remembered per browser; the first one is taken while the remembered one is not there.
 */
export function useTargetChoices(conversationId: string, projects: readonly string[], tasks: readonly PreviewTaskOption[]) {
  const [stored, setStored] = useState(readTarget);
  const folderTaskIds = usePreviewTasks(conversationId, true, tasks.map(task => task.id).join(','));
  const choices = useMemo<readonly TargetChoice[]>(() => [
    ...projects.map(project => ({ value: project, label: project, target: { project } })),
    ...tasks
      .filter(task => folderTaskIds.includes(task.id) && projects.includes(task.projectName))
      .map(task => ({
        value: `${task.projectName}${TASK_SEPARATOR}${task.id}`,
        label: `${task.projectName} · ${task.id} ${task.title}`,
        target: { project: task.projectName, task: { conversationId, taskId: task.id } },
      })),
  ], [projects, tasks, folderTaskIds, conversationId]);
  const choice = choices.find(candidate => candidate.value === stored) ?? choices[0] ?? null;
  const select = (value: string) => {
    setStored(value);
    rememberTarget(value);
  };
  return { choices, choice, select };
}

