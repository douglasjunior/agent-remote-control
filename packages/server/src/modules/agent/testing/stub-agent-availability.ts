import type { AgentAvailability, IAgentAvailabilityPort } from '../ports/agent-availability.port.js';


export class StubAgentAvailability implements IAgentAvailabilityPort {
  readonly lists: { refresh: boolean }[] = [];

  constructor(public agents: AgentAvailability[] = []) {}

  list({ refresh = false }: { readonly refresh?: boolean } = {}): Promise<AgentAvailability[]> {
    this.lists.push({ refresh });
    return Promise.resolve(this.agents);
  }
}
