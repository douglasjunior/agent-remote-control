import { useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


/**
 * The link a phone opens to reach this host: undefined until the host answers, null while remote access is off or
 * misconfigured. Asks again whenever `refreshOn` changes.
 */
export function useRemoteLink(refreshOn?: unknown): string | null | undefined {
  const { connection, status } = useConnection();
  const [link, setLink] = useState<string | null | undefined>(undefined);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'remote.link') {
      setLink(event.link);
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'remote.link.get' });
    }
  }, [connection, status, refreshOn]);

  return link;
}
