import type { PreviewMode } from '@agent-remote-control/protocol/preview';
import { useCallback, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';
import { PreviewTunnelClient } from '../../preview/preview-tunnel-client.js';

import type { PreviewTarget } from './use-preview.js';


/** Longer than this for the host's 1 MiB probe means a relay carries the connection: direct took 25 to 36 ms, a relay about 4 s. */
export const PROBE_LIMIT_MS = 1_000;

export type RemotePreviewState =
  | { readonly kind: 'connecting' }
  | { readonly kind: 'ready'; readonly tunnel: PreviewTunnelClient }
  /** No direct path to the host: the preview never takes the relay. */
  | { readonly kind: 'direct' }
  | { readonly kind: 'failed'; readonly message: string };

const CLOSE_MESSAGES = {
  closed: 'The preview connection closed.',
  unauthorized: 'The host did not accept the access token.',
  incompatible: 'The host speaks another protocol version.',
  untrusted: 'The host did not present the certificate of its link.',
} as const;

/**
 * A preview connection to the host for `target`, opened while `enabled`. It is `ready` once the host serves the target
 * and the path to it is known to be direct: when the page cannot tell (a peer-reflexive candidate with no address), a
 * throughput probe decides, and a slow one counts as a relay. `retry` opens a new connection after a failure.
 */
export function useRemotePreview(target: PreviewTarget, mode: PreviewMode, enabled: boolean) {
  const { connection } = useConnection();
  const [state, setState] = useState<RemotePreviewState>({ kind: 'connecting' });
  const [attempt, setAttempt] = useState(0);
  const { project } = target;
  const { conversationId, taskId } = target.task ?? {};

  useEffect(() => {
    if (!enabled || !connection.openPreviewChannel) {
      return undefined;
    }
    let disposed = false;
    let decided = false;
    let hostReady = false;
    let path: 'relay' | 'direct' | 'unknown' | null = null;
    /** Ends the connection with `next`, whenever it happens; the first decision before `ready` wins. */
    const end = (next: RemotePreviewState) => {
      if (!disposed) {
        decided = true;
        setState(next);
        if (next.kind !== 'ready') {
          tunnel.close();
        }
      }
    };
    const settle = async () => {
      if (!hostReady || path === null || decided || disposed) {
        return;
      }
      if (path === 'relay') {
        end({ kind: 'direct' });
        return;
      }
      if (path === 'unknown') {
        try {
          if (await tunnel.probe() > PROBE_LIMIT_MS) {
            end({ kind: 'direct' });
            return;
          }
        } catch {
          if (!decided) {
            end({ kind: 'failed', message: CLOSE_MESSAGES.closed });
          }
          return;
        }
      }
      end({ kind: 'ready', tunnel });
    };
    const channel = connection.openPreviewChannel({
      onOpen: () => tunnel.open(),
      onFrame: frame => tunnel.receive(frame),
      onClose: reason => end(reason === 'direct' ? { kind: 'direct' } : { kind: 'failed', message: CLOSE_MESSAGES[reason] }),
      onPath: (found) => {
        path = found;
        void settle();
      },
    });
    const tunnel: PreviewTunnelClient = new PreviewTunnelClient(
      channel,
      { project, ...(conversationId !== undefined && taskId !== undefined && { task: { conversationId, taskId } }), mode },
      {
        onReady: () => {
          hostReady = true;
          void settle();
        },
        onRefused: (message, status) => end(status === 403 ? { kind: 'direct' } : { kind: 'failed', message }),
      },
    );
    return () => {
      disposed = true;
      tunnel.close();
    };
  }, [connection, enabled, project, conversationId, taskId, mode, attempt]);

  const retry = useCallback(() => {
    setState({ kind: 'connecting' });
    setAttempt(current => current + 1);
  }, []);
  return { state, retry };
}
