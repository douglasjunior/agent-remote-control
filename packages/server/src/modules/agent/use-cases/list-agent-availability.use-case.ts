import type { AgentAvailability } from '@agent-remote-control/protocol/agent-availability';
import { Inject, Injectable } from '@nestjs/common';

import { IUserShellPort } from '../../child-processes/ports/user-shell.port.js';
import { AGENT_INSTALL_INSTRUCTIONS } from '../constants/agent-install-instructions.constant.js';
import { IAgentPortFactory } from '../ports/agent-port-factory.port.js';


/** Every agent this server knows and whether its CLI resolves; `refresh` reads the user's `PATH` again first; otherwise a read still running from startup is awaited. */
@Injectable()
export class ListAgentAvailabilityUseCase {
  constructor(
    @Inject(IAgentPortFactory) private readonly agents: IAgentPortFactory,
    @Inject(IUserShellPort) private readonly userShell: IUserShellPort,
  ) {}

  async execute({ refresh = false }: { readonly refresh?: boolean } = {}): Promise<AgentAvailability[]> {
    await (refresh ? this.userShell.refresh() : this.userShell.settled());
    const installed = new Set(this.agents.listAvailableAgents().map(agent => agent.agentId));
    return this.agents.listAgents().map(({ agentId, displayName }) => ({
      agentId,
      displayName,
      installed: installed.has(agentId),
      instructionsUrl: AGENT_INSTALL_INSTRUCTIONS[agentId]!,
    }));
  }
}
