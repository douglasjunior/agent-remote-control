import { createContext, type ReactNode, useContext } from 'react';

import type { AppHost } from './app-host.js';


const HostContext = createContext<AppHost | null>(null);

export function HostProvider({ host, children }: { readonly host: AppHost; readonly children: ReactNode }) {
  return <HostContext.Provider value={host}>{children}</HostContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useHost(): AppHost {
  const host = useContext(HostContext);
  if (!host) {
    throw new Error('useHost must be used inside HostProvider');
  }
  return host;
}
