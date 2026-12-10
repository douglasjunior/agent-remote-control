import type { PreviewMode, PreviewServiceState, PreviewTask } from '@agent-remote-control/protocol/preview';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { useMemo } from 'react';


type PreviewStateEvent = Extract<ServerEvent, { type: 'preview.state' }>;

/** What the server last said about a preview: whether it is configured, the previews it offers and what it is doing. */
export type PreviewView = Omit<PreviewStateEvent, 'type' | 'project' | 'task' | 'mode'>;

/** What a preview shows: a project folder, or the folder of one task of a conversation. */
export type PreviewTarget = { readonly project: string; readonly task?: PreviewTask };

/** Where `service` of the preview is, while the preview runs it. */
export function serviceStateOf(view: PreviewView | null, service: string | null): PreviewServiceState | undefined {
  return view === null || service === null || view.state.status === 'stopped'
    ? undefined
    : view.state.services.find(candidate => candidate.name === service);
}

/** `target` with an identity that changes only when the target does, whatever the identity of the object the caller passed. */
export function useStablePreviewTarget(target: PreviewTarget | null): PreviewTarget | null {
  const project = target?.project;
  const conversationId = target?.task?.conversationId;
  const taskId = target?.task?.taskId;
  return useMemo<PreviewTarget | null>(
    () => project === undefined ? null : { project, ...(conversationId !== undefined && taskId !== undefined && { task: { conversationId, taskId } }) },
    [project, conversationId, taskId],
  );
}

export function previewKey(target: PreviewTarget, mode: PreviewMode): string {
  return `${mode}|${target.project}|${target.task?.conversationId ?? ''}|${target.task?.taskId ?? ''}`;
}

/** Whether an event of the server is about `target`. */
export function sameTarget(event: { readonly project: string; readonly task?: PreviewTask }, target: PreviewTarget): boolean {
  return event.project === target.project && event.task?.conversationId === target.task?.conversationId && event.task?.taskId === target.task?.taskId;
}
