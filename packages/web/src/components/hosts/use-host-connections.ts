import type { PendingQuestion } from '@agent-remote-control/protocol/pending-question';
import { useEffect, useRef, useState } from 'react';

import { tokenStoreOf, type KnownHost } from '../../connection/known-hosts.js';
import type { ConnectionStatus, ConnectionTransport, IServerConnection } from '../../connection/server-connection.js';
import { WebRtcServerConnection } from '../../connection/webrtc-server-connection.js';


/** What the home screen knows of a host it holds a connection to. */
export type HostLive = {
  readonly status: ConnectionStatus;
  readonly transport: ConnectionTransport;
  readonly questions: readonly PendingQuestion[];
};

export type CreateHostConnection = (host: KnownHost) => IServerConnection;

export const createHostConnection: CreateHostConnection = ({ instanceId, fingerprint }) =>
  new WebRtcServerConnection(tokenStoreOf(instanceId), { instanceId, fingerprint });

const CONNECTING: HostLive = { status: 'connecting', transport: 'webrtc', questions: [] };

/**
 * One connection per host that still has its access token, each asking its host for the questions waiting for the
 * user: once connected, and again whenever a question is asked or settled in any of its conversations. A host that
 * leaves the list loses its connection; every connection closes when the screen goes away.
 */
export function useHostConnections(hosts: readonly KnownHost[], create: CreateHostConnection = createHostConnection): ReadonlyMap<string, HostLive> {
  const [live, setLive] = useState<ReadonlyMap<string, HostLive>>(new Map());
  const held = useRef(new Map<string, () => void>());
  const wanted = hosts.filter(host => host.hasToken);
  const key = wanted.map(host => host.instanceId).join(',');

  useEffect(() => {
    const update = (instanceId: string, change: Partial<HostLive>) =>
      setLive(current => new Map(current).set(instanceId, { ...current.get(instanceId) ?? CONNECTING, ...change }));
    const ids = new Set(wanted.map(host => host.instanceId));
    for (const [instanceId, release] of held.current) {
      if (!ids.has(instanceId)) {
        release();
        held.current.delete(instanceId);
        setLive((current) => {
          const next = new Map(current);
          next.delete(instanceId);
          return next;
        });
      }
    }
    for (const host of wanted.filter(({ instanceId }) => !held.current.has(instanceId))) {
      const connection = create(host);
      const { instanceId } = host;
      const unsubscribe = [
        connection.onStatus((status) => {
          update(instanceId, { status, ...status !== 'open' && { questions: [] } });
          if (status === 'open') {
            connection.send({ type: 'questions.pending' });
          }
        }),
        connection.onTransport(transport => update(instanceId, { transport })),
        connection.onEvent((event) => {
          if (event.type === 'questions.pending') {
            update(instanceId, { questions: event.questions });
          } else if (event.type === 'conversation.entry' && event.entry.type === 'question') {
            connection.send({ type: 'questions.pending' });
          }
        }),
      ];
      held.current.set(instanceId, () => {
        unsubscribe.forEach(off => off());
        connection.disconnect();
      });
      update(instanceId, { transport: connection.transport });
      connection.connect();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => () => {
    held.current.forEach(release => release());
    held.current.clear();
  }, []);

  return live;
}
