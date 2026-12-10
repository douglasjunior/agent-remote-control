import type { PreviewMode } from '@agent-remote-control/protocol/preview';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';

import { previewKey, type PreviewTarget, type PreviewView, sameTarget, useStablePreviewTarget } from './preview-view.js';
import { usePreviewChoice } from './use-preview-choice.js';


const NO_TASKS: readonly string[] = [];

/** How often the panel asks about the preview, which keeps the server from stopping it as idle. */
export const PREVIEW_POLL_MS = 60_000;

/**
 * A preview of `target` in `mode` while `active`, of the conversation `conversationId`, showing the preview
 * `usePreviewChoice` picks (`service`, changed with `selectService`). It opens it, which makes the server start it and
 * the services it needs when they are not running, asks again every `PREVIEW_POLL_MS` to keep it from stopping as
 * idle, and opens it again on a reconnection, when the server stopped it as idle or as changed, or when an agent
 * recorded the project's preview again. A preview stopped with the server comes back with the reconnection, and one
 * stopped with its task folder is not opened again. It keeps the latest `preview.state` of every preview and offers
 * `retry` after a failure and `rebuild`. `refusal` holds why the server would not answer, until the next state arrives.
 */
export function usePreview(conversationId: string, target: PreviewTarget | null, mode: PreviewMode, active: boolean) {
  const { connection, status } = useConnection();
  const [views, setViews] = useState<Readonly<Record<string, PreviewView>>>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const current = useStablePreviewTarget(target);
  const view = current === null ? null : views[previewKey(current, mode)] ?? null;
  const { requested, service, select: selectService } = usePreviewChoice(conversationId, current, mode, view);
  const watching = active && current !== null && status === 'open';
  const open = useCallback(() => {
    if (current !== null) {
      connection.send({ type: 'preview.open', ...current, mode, ...(requested !== undefined && { service: requested }) });
    }
  }, [connection, current, mode, requested]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.state') {
      const { type: _type, project: name, task, mode: stateMode, ...state } = event;
      setViews(known => ({ ...known, [previewKey({ project: name, task }, stateMode)]: state }));
      setRefusal(null);
      if (watching && event.state.status === 'stopped' && (event.state.reason === 'idle' || event.state.reason === 'changed') && event.configured && current !== null && sameTarget(event, current) && event.mode === mode) {
        open();
      }
    } else if (event.type === 'preview.changed' && watching && current !== null && event.project === current.project) {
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
      connection.send({ type: 'preview.retry', ...current, mode, ...(requested !== undefined && { service: requested }) });
    }
  }, [connection, current, mode, requested]);

  const rebuild = useCallback(() => {
    if (current !== null && service !== null) {
      setRefusal(null);
      connection.send({ type: 'preview.rebuild', ...current, service });
    }
  }, [connection, current, service]);

  return { view, service, selectService, refusal, reloadCount, retry, rebuild };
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
    } else if (event.type === 'preview.state' && event.state.status === 'stopped' && event.state.reason === 'released' && event.task?.conversationId === conversationId) {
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
