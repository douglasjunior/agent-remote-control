import { Injectable } from '@nestjs/common';

import { InstallAgentUseCase } from '../../agent/use-cases/install-agent.use-case.js';
import { ListAgentInstallsUseCase } from '../../agent/use-cases/list-agent-installs.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebAgentAuthService } from './web-agent-auth.service.js';
import { WebConnectionRegistryService } from './web-connection-registry.service.js';


/**
 * The agents of Settings › Agents: whether each is installed, "Install", "Update" and "Check again". An install is
 * followed by every connection, and its end sends the agents and their login state again.
 */
@Injectable()
export class WebAgentInstallService {
  constructor(
    private readonly installAgent: InstallAgentUseCase,
    private readonly listInstalls: ListAgentInstallsUseCase,
    private readonly registry: WebConnectionRegistryService,
    private readonly agentAuth: WebAgentAuthService,
  ) {}

  async list(connection: IClientConnection, refresh = false): Promise<void> {
    connection.send({ type: 'agents.installs', agents: await this.listInstalls.execute({ refresh }) });
    if (refresh) {
      await this.agentAuth.publishStatus();
    }
  }

  async install(agentId: string, update = false): Promise<void> {
    this.registry.broadcast({ type: 'agents.install', agentId, state: 'installing' });
    const outcome = await this.installAgent.execute(agentId, { update });
    this.registry.broadcast(outcome.ok
      ? { type: 'agents.install', agentId, state: 'installed' }
      : { type: 'agents.install', agentId, state: 'failed', error: outcome.error });
    this.registry.broadcast({ type: 'agents.installs', agents: await this.listInstalls.execute() });
    if (outcome.ok) {
      await this.agentAuth.publishStatus();
    }
  }
}
