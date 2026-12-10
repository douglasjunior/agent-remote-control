import type { PreviewMode, PreviewServiceState, PreviewTask } from '@agent-remote-control/protocol/preview';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { serverText } from '../../i18n/server-message.js';

import { forgetPreviewService, readPreviewService, rememberPreviewService } from './preview-service-memory.js';


type PreviewStateEvent = Extract<ServerEvent, { type: 'preview.state' }>;

/** What the server last said about a preview: whether it is configured, the previews it offers and what it is doing. */
export type PreviewView = Omit<PreviewStateEvent, 'type' | 'project' | 'task' | 'mode'>;

/** Where `service` of the preview is, while the preview runs it. */
export function serviceStateOf(view: PreviewView | null, service: string | null): PreviewServiceState | undefined {
  return view === null || service === null || view.state.status === 'stopped'
    ? undefined
    : view.state.services.find(candidate => candidate.name === service);
}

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
 * The preview (a web service) the person chose, or the server focused last, for the project in this conversation (kept
 * across reloads), while the project still offers it or before the server said what it offers.
 */
function requestedService(wanted: string | undefined, view: PreviewView | null): string | undefined {
  return wanted !== undefined && (view === null || view.previews.includes(wanted)) ? wanted : undefined;
}

/**
 * A preview of `target` in `mode` while `active`, of the conversation `conversationId`: `service` is the web service
 * shown, the one requested (`selectService` changes it, and so does a `preview.focus` that names one) or else the
 * project's first, which the server opens when the commands name none. It opens it, which makes the server start it and the services it needs when they are not running, asks again every
 * `PREVIEW_POLL_MS` to keep it from stopping as idle, and opens it again on a reconnection, when the server stopped it
 * as idle or as changed, or when an agent recorded the project's preview again. A preview stopped with the server comes back with the
 * reconnection, and one stopped with its task folder is not opened again. It keeps the latest `preview.state` of every
 * preview and offers `retry` after a failure and `rebuild`. `refusal` holds why the server would not answer, until the
 * next state arrives.
 */
export function usePreview(conversationId: string, target: PreviewTarget | null, mode: PreviewMode, active: boolean) {
  const { connection, status } = useConnection();
  const [views, setViews] = useState<Readonly<Record<string, PreviewView>>>({});
  const [refusal, setRefusal] = useState<string | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const current = useStablePreviewTarget(target);
  const currentKey = current === null ? null : previewKey(current, mode);
  const view = currentKey === null ? null : views[currentKey] ?? null;
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>({});
  /** A preview the server refused as one the project does not offer, by target and mode: it is not asked for again there. */
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const wanted = current === null ? undefined : chosen[current.project] ?? readPreviewService(conversationId, current.project);
  const requested = currentKey !== null && wanted === refused[currentKey] ? undefined : requestedService(wanted, view);
  const service = requested ?? view?.previews[0] ?? null;
  const watching = active && current !== null && status === 'open';
  const open = useCallback(() => {
    if (current !== null) {
      connection.send({ type: 'preview.open', ...current, mode, ...(requested !== undefined && { service: requested }) });
    }
  }, [connection, current, mode, requested]);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.state') {
      const { type: _type, project: name, task, mode: stateMode, ...state } = event;
      const stateKey = previewKey({ project: name, task }, stateMode);
      setViews(known => ({ ...known, [stateKey]: state }));
      // The server offers a refused preview again: it may be asked for again.
      setRefused((known) => {
        const refusedHere = known[stateKey];
        if (refusedHere === undefined || !state.previews.includes(refusedHere)) {
          return known;
        }
        const { [stateKey]: _offered, ...others } = known;
        return others;
      });
      setRefusal(null);
      if (watching && event.state.status === 'stopped' && (event.state.reason === 'idle' || event.state.reason === 'changed') && event.configured && current !== null && sameTarget(event, current) && event.mode === mode) {
        open();
      }
    } else if (event.type === 'preview.changed' && watching && current !== null && event.project === current.project) {
      open();
    } else if (event.type === 'preview.focus' && event.conversationId === conversationId && event.service !== undefined) {
      const { service: focused } = event;
      setChosen(known => ({ ...known, [event.target.project]: focused }));
    } else if (event.type === 'preview.reload' && current !== null && sameTarget(event, current)) {
      setReloadCount(count => count + 1);
    } else if (event.type === 'preview.refused' && current !== null && sameTarget(event, current) && (event.mode ?? 'dev') === mode) {
      setRefusal(serverText(event.reason, event));
      if (event.code === 'preview.unknownService' && event.service !== undefined && event.service === requested) {
        const { service: unknown } = event;
        setRefused(known => ({ ...known, [previewKey(current, mode)]: unknown }));
        // A dev preview is every web service, so one unknown in dev is gone; bundled offers only the ones with a build.
        if (mode === 'dev') {
          forgetPreviewService(conversationId, current.project);
          setChosen(({ [current.project]: _forgotten, ...known }) => known);
        }
      }
    }
  }), [connection, conversationId, current, mode, requested, watching, open]);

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

  const selectService = useCallback((next: string) => {
    if (current !== null) {
      rememberPreviewService(conversationId, current.project, next);
      setChosen(known => ({ ...known, [current.project]: next }));
      setRefused(({ [previewKey(current, mode)]: _picked, ...known }) => known);
    }
  }, [conversationId, current, mode]);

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
