import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


type PreviewStateEvent = Extract<ServerEvent, { type: 'preview.state' }>;

/** What the server last said about a preview. */
export type PreviewView = Omit<PreviewStateEvent, 'type' | 'project' | 'task' | 'mode'>;

/** What a preview shows: a project folder, or the folder of one task of a conversation. */
export type PreviewTarget = { readonly project: string; readonly task?: PreviewTask };

/** What a start can set besides the target: the commands a project runs with, kept by the server for it. */
export type PreviewStartOptions = {
  readonly setupCommand?: string | null;
  readonly command?: string;
  readonly buildCommand?: string;
  readonly outputDir?: string;
  readonly workingDir?: string;
};

/** How often the panel asks about the preview, which keeps the server from stopping it as idle. */
export const PREVIEW_POLL_MS = 60_000;

export function previewKey(target: PreviewTarget, mode: PreviewMode): string {
  return `${mode}|${target.project}|${target.task?.conversationId ?? ''}|${target.task?.taskId ?? ''}`;
}

function sameTarget(event: { project: string; task?: PreviewTask }, target: PreviewTarget): boolean {
  return event.project === target.project && event.task?.conversationId === target.task?.conversationId && event.task?.taskId === target.task?.taskId;
}

/**
 * The preview of `target` in `mode` while `active`: it asks for the state, keeps the latest `preview.state` of every
 * preview, and offers `start`, `rebuild` and `stop`. `refusal` holds why the server would not start it, until the next
 * state arrives.
 */
export function usePreview(target: PreviewTarget | null, mode: PreviewMode, active: boolean) {
  const { connection, status } = useConnection();
  const [views, setViews] = useState<Readonly<Record<string, PreviewView>>>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const project = target?.project;
  const conversationId = target?.task?.conversationId;
  const taskId = target?.task?.taskId;
  const current = useMemo<PreviewTarget | null>(
    () => project === undefined ? null : { project, ...(conversationId !== undefined && taskId !== undefined && { task: { conversationId, taskId } }) },
    [project, conversationId, taskId],
  );
  const currentKey = current === null ? null : previewKey(current, mode);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.state') {
      const { type: _type, project: name, task, mode: stateMode, ...view } = event;
      setViews(known => ({ ...known, [previewKey({ project: name, task }, stateMode)]: view }));
      setRefusal(null);
    } else if (event.type === 'preview.refused' && current !== null && sameTarget(event, current) && (event.mode ?? 'dev') === mode) {
      setRefusal(event.reason);
    }
  }), [connection, current, mode]);

  useEffect(() => {
    if (!active || current === null || status !== 'open') {
      return undefined;
    }
    const ask = () => connection.send({ type: 'preview.get', ...current, mode });
    ask();
    const timer = setInterval(ask, PREVIEW_POLL_MS);
    return () => clearInterval(timer);
  }, [connection, status, active, current, mode]);

  const start = useCallback((options: PreviewStartOptions = {}) => {
    if (current !== null) {
      setRefusal(null);
      connection.send({ type: 'preview.start', ...current, mode, ...options });
    }
  }, [connection, current, mode]);

  const stop = useCallback(() => {
    if (current !== null) {
      connection.send({ type: 'preview.stop', ...current, mode });
    }
  }, [connection, current, mode]);

  const rebuild = useCallback(() => {
    if (current !== null) {
      setRefusal(null);
      connection.send({ type: 'preview.rebuild', ...current });
    }
  }, [connection, current]);

  return { view: currentKey === null ? null : views[currentKey] ?? null, refusal, start, stop, rebuild };
}

/** The ids of the tasks of a conversation that have a folder to preview, asked again whenever `refreshKey` changes. */
export function usePreviewTasks(conversationId: string, active: boolean, refreshKey: string): readonly string[] {
  const { connection, status } = useConnection();
  const [taskIds, setTaskIds] = useState<readonly string[]>([]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.targets' && event.conversationId === conversationId) {
      setTaskIds(event.taskIds);
    } else if (event.type === 'preview.focus' && event.conversationId === conversationId && event.target.task !== undefined) {
      const taskId = event.target.task.taskId;
      setTaskIds(current => (current.includes(taskId) ? current : [...current, taskId]));
    }
  }), [connection, conversationId]);

  useEffect(() => {
    if (active && status === 'open') {
      connection.send({ type: 'preview.targets', conversationId });
    }
  }, [connection, status, active, conversationId, refreshKey]);

  return taskIds;
}
