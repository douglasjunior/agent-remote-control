import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


/** The link a phone opens to reach this host: undefined until the host answers, null while remote access is off or misconfigured. */
type RemoteLink = { readonly link: string | null | undefined };

const RemoteLinkContext = createContext<RemoteLink | null>(null);

/**
 * The remote link, one copy per connection: asked for once connected, and kept current by the `remote.link` the host
 * sends whenever the link changes, so nothing asks again after a setting is saved.
 */
export function RemoteLinkProvider({ children }: { readonly children: ReactNode }) {
  const { connection, status } = useConnection();
  const [state, setState] = useState<RemoteLink>({ link: undefined });

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'remote.link') {
      setState({ link: event.link });
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'remote.link.get' });
    }
  }, [connection, status]);

  return <RemoteLinkContext.Provider value={state}>{children}</RemoteLinkContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useRemoteLink(): string | null | undefined {
  const value = useContext(RemoteLinkContext);
  if (!value) {
    throw new Error('useRemoteLink must be used inside RemoteLinkProvider');
  }
  return value.link;
}
