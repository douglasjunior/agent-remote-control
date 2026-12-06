import { Injectable } from '@nestjs/common';

import { ListAgentAvailabilityUseCase } from '../../agent/use-cases/list-agent-availability.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebAgentAuthService } from './web-agent-auth.service.js';


/**
 * The agents of Settings › Agents: whether each CLI is installed, and "Check again", which reads the `PATH` again and
 * sends the login state of the agents too.
 */
@Injectable()
export class WebAgentAvailabilityService {
  constructor(
    private readonly listAvailability: ListAgentAvailabilityUseCase,
    private readonly agentAuth: WebAgentAuthService,
  ) {}

  async list(connection: IClientConnection, refresh = false): Promise<void> {
    connection.send({ type: 'agents.availability', agents: await this.listAvailability.execute({ refresh }) });
    if (refresh) {
      await this.agentAuth.publishStatus();
    }
  }
}
