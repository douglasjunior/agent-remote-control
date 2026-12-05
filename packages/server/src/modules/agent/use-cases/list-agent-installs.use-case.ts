import type { AgentInstallInfo } from '@agent-remote-control/protocol/agent-install';
import { Inject, Injectable } from '@nestjs/common';

import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IAgentInstallerPort } from '../ports/agent-installer.port.js';
import { IAgentPortFactory } from '../ports/agent-port-factory.port.js';


/** Every agent this server knows, whether it is installed and how it installs; `refresh` reads the user's `PATH` first. */
@Injectable()
export class ListAgentInstallsUseCase {
  constructor(
    @Inject(IAgentInstallerPort) private readonly installer: IAgentInstallerPort,
    @Inject(IAgentPortFactory) private readonly agents: IAgentPortFactory,
    @Inject(IUserPathPort) private readonly userPath: IUserPathPort,
  ) {}

  async execute({ refresh = false }: { readonly refresh?: boolean } = {}): Promise<AgentInstallInfo[]> {
    if (refresh) {
      await this.userPath.refresh();
    }
    const available = new Set(this.agents.listAvailableAgents().map(agent => agent.agentId));
    return this.agents.listAgents().map(({ agentId, displayName }) => {
      const recipe = this.installer.recipe(agentId);
      return {
        agentId,
        displayName,
        installed: available.has(agentId),
        ...(recipe ? { method: recipe.method } : {}),
        ...(recipe?.instructionsUrl ? { instructionsUrl: recipe.instructionsUrl } : {}),
      };
    });
  }
}
