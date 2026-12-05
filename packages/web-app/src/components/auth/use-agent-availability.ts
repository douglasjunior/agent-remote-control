import type { AgentAvailability } from '@agent-remote-control/protocol/agent-availability';
import { useCallback, useEffect, useState } from 'react';

import { useConnection } from '../../connection/connection-context.js';


export type AgentAvailabilityView = {
  /** `null` until the first answer. */
  readonly agents: readonly AgentAvailability[] | null;
  /** Reads the user's `PATH` again on the server, for a CLI installed after it started. */
  readonly checkAgain: () => void;
};

/** Which agent CLIs the server found: asked when the component mounts and again on "Check again". */
export function useAgentAvailability(): AgentAvailabilityView {
  const { connection, status } = useConnection();
  const [agents, setAgents] = useState<readonly AgentAvailability[] | null>(null);

  useEffect(() => connection.onEvent((event) => {
    if (event.type === 'agents.availability') {
      setAgents(event.agents);
    }
  }), [connection]);

  useEffect(() => {
    if (status === 'open') {
      connection.send({ type: 'agents.availability' });
    }
  }, [connection, status]);

  const checkAgain = useCallback(() => connection.send({ type: 'agents.availability', refresh: true }), [connection]);

  return { agents, checkAgain };
}
