import { Inject, Injectable } from '@nestjs/common';

import { IAgentRegistryPort } from '../ports/agent-registry.port.js';

import { DelegationLimitsConfigService } from './delegation-limits-config.service.js';


/**
 * A conversation runs one agent per role. A role that takes several tasks at once, with the setting on, runs one agent
 * per task: each is kept under its role and its task.
 */
@Injectable()
export class DelegationSlotService {
  constructor(
    @Inject(IAgentRegistryPort) private readonly agentRegistry: IAgentRegistryPort,
    private readonly limits: DelegationLimitsConfigService,
  ) {}

  slotOf(role: string, artifactId?: string | null): string {
    const parallel = artifactId && this.agentRegistry.getDelegationContract(role).parallelTasks && this.limits.allowsParallelDevelopers();
    return parallel ? `${role.toUpperCase()}:${artifactId}` : role.toUpperCase();
  }
}
