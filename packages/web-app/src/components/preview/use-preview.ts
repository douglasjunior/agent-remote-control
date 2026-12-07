import type { PreviewMode, PreviewTask } from '@agent-remote-control/protocol/preview';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';


type PreviewStateEvent = Extract<ServerEvent, { type: 'preview.state' }>;

/** What the server last said about a preview. */
export type PreviewView = PreviewStateEvent extends infer State ? State extends unknown ? Omit<State, 'type' | 'project' | 'task' | 'mode'> : never : never;

/** What a preview shows: a project folder, or the folder of one task of a conversation. */
export type PreviewTarget = { readonly project: string; readonly task?: PreviewTask };

const NO_TASKS: readonly string[] = [];

/** How often the panel asks about the preview, which keeps the server from stopping it as idle. */
export const PREVIEW_POLL_MS = 60_000;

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

function sameTarget(event: { project: string; task?: PreviewTask }, target: PreviewTarget): boolean {
  return event.project === target.project && event.task?.conversationId === target.task?.conversationId && event.task?.taskId === target.task?.taskId;
}

/**
 * The preview of `target` in `mode` while `active`: it opens it, which makes the server start it when it is not
 * running, asks again every `PREVIEW_POLL_MS` to keep it from stopping as idle, and opens it again on a reconnection or
 * when the server stopped it as idle or says the commands of its project changed. A preview stopped with the server
 * comes back with the reconnection, and one stopped with its task folder is not opened again. It keeps the latest `preview.state` of every preview and offers `retry` after a
 * failure and `rebuild`. `refusal` holds why the server would not answer, until the next state arrives.
 */
export function usePreview(target: PreviewTarget | null, mode: PreviewMode, active: boolean) {
  const { connection, status } = useConnection();
  const [views, setViews] = useState<Readonly<Record<string, PreviewView>>>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const current = useStablePreviewTarget(target);
  const currentKey = current === null ? null : previewKey(current, mode);
  const view = currentKey === null ? null : views[currentKey] ?? null;
  const watching = active && current !== null && status === 'open';
  const open = useCallback(() => {
    if (current !== null) {
      connection.send({ type: 'preview.open', ...current, mode });
    }
  }, [connection, current, mode]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.state') {
      const { type: _type, project: name, task, mode: stateMode, ...state } = event;
      setViews(known => ({ ...known, [previewKey({ project: name, task }, stateMode)]: state }));
      setRefusal(null);
      if (watching && event.status === 'stopped' && event.reason === 'idle' && event.configured && current !== null && sameTarget(event, current) && event.mode === mode) {
        open();
      }
    } else if (event.type === 'preview.commands' && watching && current !== null && event.project === current.project) {
      open();
    } else if (event.type === 'preview.reload' && current !== null && sameTarget(event, current)) {
      setReloadCount(count => count + 1);
    } else if (event.type === 'preview.refused' && current !== null && sameTarget(event, current) && (event.mode ?? 'dev') === mode) {
      setRefusal(serverText(event.reason, event));
    }
  }), [connection, current, mode, watching, open]);

  useEffect(() => {
    if (!watching) {
      return undefined;
    }
    open();
    const timer = setInterval(open, PREVIEW_POLL_MS);
    return () => clearInterval(timer);
  }, [watching, open]);

  const retry = useCallback(() => {
    if (current !== null) {
      setRefusal(null);
      connection.send({ type: 'preview.retry', ...current, mode });
    }
  }, [connection, current, mode]);

  const rebuild = useCallback(() => {
    if (current !== null) {
      setRefusal(null);
      connection.send({ type: 'preview.rebuild', ...current });
    }
  }, [connection, current]);

  return { view, refusal, reloadCount, retry, rebuild };
}

/**
 * The ids of the tasks of a conversation that have a folder to preview. The server answers once when the panel opens or
 * the connection comes back, and pushes a fresh list whenever a task folder is created or released; the preview of a
 * folder stopped as `released` takes the folder off the list at once. `loaded` tells that
 * the list has been answered, so a choice is not judged against an empty list.
 */
export function usePreviewTasks(conversationId: string, active: boolean): { readonly taskIds: readonly string[]; readonly loaded: boolean } {
  const { connection, status } = useConnection();
  const [known, setKnown] = useState<{ readonly conversationId: string; readonly taskIds: readonly string[] } | null>(null);
  const [focused, setFocused] = useState<readonly string[]>([]);
  const [released, setReleased] = useState<readonly string[]>([]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.targets' && event.conversationId === conversationId) {
      setKnown({ conversationId, taskIds: event.taskIds });
      setFocused([]);
      setReleased([]);
    } else if (event.type === 'preview.state' && event.status === 'stopped' && event.reason === 'released' && event.task?.conversationId === conversationId) {
      const taskId = event.task.taskId;
      setReleased(current => [...current, taskId]);
    } else if (event.type === 'preview.focus' && event.conversationId === conversationId && event.target.task !== undefined) {
      const taskId = event.target.task.taskId;
      setFocused(current => (current.includes(taskId) ? current : [...current, taskId]));
    }
  }), [connection, conversationId]);

  useEffect(() => {
    if (active && status === 'open') {
      connection.send({ type: 'preview.targets', conversationId });
    }
  }, [connection, status, active, conversationId]);

  const loaded = known?.conversationId === conversationId;
  const answered = loaded ? known.taskIds : NO_TASKS;
  const taskIds = useMemo(
    () => [...answered, ...focused.filter(id => !answered.includes(id))].filter(id => !released.includes(id)),
    [answered, focused, released],
  );
  return { taskIds, loaded };
}
