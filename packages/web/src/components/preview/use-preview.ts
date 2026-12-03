import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { useCallback, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


type PreviewStateEvent = Extract<ServerEvent, { type: 'preview.state' }>;

/** What the server last said about a project's preview. */
export type PreviewView = Omit<PreviewStateEvent, 'type' | 'project'>;

/** How often the panel asks about the preview, which keeps the server from stopping it as idle. */
export const PREVIEW_POLL_MS = 60_000;

/**
 * The preview of `project` while `active`: it asks for the state, keeps the latest `preview.state`, and offers
 * `start` and `stop`. `refusal` holds why the server would not start it, until the next state arrives.
 */
export function usePreview(project: string | null, active: boolean) {
  const { connection, status } = useConnection();
  const [views, setViews] = useState<Readonly<Record<string, PreviewView>>>({});
  const [refusal, setRefusal] = useState<string | null>(null);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'preview.state') {
      const { type: _type, project: name, ...view } = event;
      setViews(current => ({ ...current, [name]: view }));
      setRefusal(null);
    } else if (event.type === 'preview.refused' && event.project === project) {
      setRefusal(event.reason);
    }
  }), [connection, project]);

  useEffect(() => {
    if (!active || project === null || status !== 'open') {
      return undefined;
    }
    const ask = () => connection.send({ type: 'preview.get', project });
    ask();
    const timer = setInterval(ask, PREVIEW_POLL_MS);
    return () => clearInterval(timer);
  }, [connection, status, active, project]);

  const start = useCallback((command?: string) => {
    if (project !== null) {
      setRefusal(null);
      connection.send({ type: 'preview.start', project, ...(command !== undefined && { command }) });
    }
  }, [connection, project]);

  const stop = useCallback(() => {
    if (project !== null) {
      connection.send({ type: 'preview.stop', project });
    }
  }, [connection, project]);

  return { view: project === null ? null : views[project] ?? null, refusal, start, stop };
}
