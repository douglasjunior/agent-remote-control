import type { LanAccess } from '@agent-remote-control/protocol/lan-access';
import { useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


/**
 * How devices of the local network reach the server, undefined until it answers. Asked whenever the connection opens
 * and each time the caller mounts, since the machine joins and leaves networks while the server runs.
 */
export function useLanAccess(): LanAccess | undefined {
  const { connection, status } = useConnection();
  const [access, setAccess] = useState<LanAccess>();

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'lan.access') {
      setAccess(event.access);
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'lan.access.get' });
    }
  }, [connection, status]);

  return access;
}
