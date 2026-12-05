import { Inject, Injectable } from '@nestjs/common';

import { IAgentAvailabilityPort } from '../../agent/ports/agent-availability.port.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebAgentAuthService } from './web-agent-auth.service.js';


/**
 * The agents of Settings › Agents: whether each CLI is installed, with its version, and "Check again", which reads the
 * `PATH` again and sends the login state of the agents too.
 */
@Injectable()
export class WebAgentAvailabilityService {
  constructor(
    @Inject(IAgentAvailabilityPort) private readonly availability: IAgentAvailabilityPort,
    private readonly agentAuth: WebAgentAuthService,
  ) {}

  async list(connection: IClientConnection, refresh = false): Promise<void> {
    const agents = await this.availability.list({ refresh });
    connection.send({
      type: 'agents.installs',
      agents: agents.map(({ agentId, displayName, installed, version, instructionsUrl }) => ({
        agentId,
        displayName,
        installed,
        ...(version ? { version } : {}),
        ...(instructionsUrl ? { instructionsUrl } : {}),
      })),
    });
    if (refresh) {
      await this.agentAuth.publishStatus();
    }
  }
}
