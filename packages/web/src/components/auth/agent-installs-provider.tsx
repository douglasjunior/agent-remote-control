import type { AgentInstallInfo } from '@agent-remote-control/protocol/agent-install';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


export type AgentInstalls = {
  /** `null` until the first answer. */
  readonly agents: readonly AgentInstallInfo[] | null;
  /** Reads the user's `PATH` again, for a CLI installed after the server started. */
  readonly checkAgain: () => void;
};

const AgentInstallsContext = createContext<AgentInstalls | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useAgentInstalls(): AgentInstalls {
  return useContext(AgentInstallsContext)!;
}

/**
 * Which agent CLIs the server found on its `PATH`, kept for the whole app: the Agents section of the hub and the first
 * run read it. The app installs no CLI; a missing one links to its vendor's instructions.
 */
export function AgentInstallsProvider({ children }: { readonly children: ReactNode }) {
  const { connection, status } = useConnection();
  const [agents, setAgents] = useState<readonly AgentInstallInfo[] | null>(null);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'agents.installs') {
      setAgents(event.agents);
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'agents.installs' });
    }
  }, [connection, status]);

  const checkAgain = useCallback(() => connection.send({ type: 'agents.installs', refresh: true }), [connection]);

  const value = useMemo(() => ({ agents, checkAgain }), [agents, checkAgain]);

  return <AgentInstallsContext.Provider value={value}>{children}</AgentInstallsContext.Provider>;
}
