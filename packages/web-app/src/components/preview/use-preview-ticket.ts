import { useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { requestPreviewTicket, type IssuedPreviewTicket } from '../../preview/request-preview-ticket.js';

import { previewKey, type PreviewTarget, useStablePreviewTarget } from './preview-view.js';


type Answer = { readonly key: string; readonly ticket: IssuedPreviewTicket } | { readonly key: string; readonly error: string };

type PreviewTicketOptions = {
  /** What the ticket opens. */
  readonly target: PreviewTarget | null;
  /** The web service whose page it opens. */
  readonly service: string | null;
  /** The hostname the page reaches the proxy on, which the ticket is bound to. */
  readonly host: string;
  /** The port of the running proxy, or `undefined` while the preview does not run. */
  readonly port: number | undefined;
  /** Changes whenever the frame must load a new ticket, as a reload does. */
  readonly refresh: string;
  readonly active: boolean;
};

/**
 * The single-use ticket the proxy frame loads. A ticket is asked for again when the target, the proxy port or `refresh`
 * changes, and dropped while the preview does not run. `error` holds why the server did not issue it, until `retry`
 * asks again.
 */
export function usePreviewTicket({ target, service, host, port, refresh, active }: PreviewTicketOptions) {
  const { connection, status } = useConnection();
  const stable = useStablePreviewTarget(target);
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const key = stable === null || service === null || port === undefined ? null : `${previewKey(stable, 'dev')}|${service}|${host}|${port}|${refresh}|${attempt}`;

  const running = key !== null;
  // A ticket is single-use, so the answer is dropped when the preview stops, even if it starts again on the same port.
  useEffect(() => () => setAnswer(null), [running]);

  useEffect(() => {
    if (!active || key === null || status !== 'open' || stable === null || service === null || answer?.key === key) {
      return undefined;
    }
    const controller = new AbortController();
    requestPreviewTicket(connection, { ...stable, service, host }, controller.signal).then(
      ticket => setAnswer({ key, ticket }),
      (error: Error) => {
        if (!controller.signal.aborted) {
          setAnswer({ key, error: error.message });
        }
      },
    );
    return () => controller.abort();
  }, [active, answer?.key, connection, host, key, service, stable, status]);

  const current = answer?.key === key ? answer : null;
  return {
    ticket: current !== null && 'ticket' in current ? current.ticket : null,
    error: current !== null && 'error' in current ? current.error : null,
    retry: () => setAttempt(count => count + 1),
  };
}
