import type { RequirementInstallName } from '@agent-remote-control/protocol/requirements';
import { Injectable } from '@nestjs/common';

import type { RequirementRequester } from '../../requirements/models/requirement-requester.model.js';
import { CheckRequirementsUseCase } from '../../requirements/use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from '../../requirements/use-cases/install-requirement.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';
import { isOnServerMachine } from '../utils/server-machine.util.js';


/** What the first run checks on the machine, and the install it offers for it; both answer the asking connection only. */
@Injectable()
export class WebRequirementsService {
  constructor(
    private readonly checkRequirements: CheckRequirementsUseCase,
    private readonly installRequirement: InstallRequirementUseCase,
  ) {}

  async get(connection: IClientConnection, refresh = false): Promise<void> {
    const report = await this.checkRequirements.execute({ refresh, ...this.requester(connection) });
    connection.send({ type: 'requirements', ...report });
  }

  async install(connection: IClientConnection, name: RequirementInstallName): Promise<void> {
    const outcome = await this.installRequirement.execute(name, this.requester(connection));
    if (outcome.ok) {
      connection.send({ type: 'requirements.install', name, state: 'started' });
      return;
    }
    const { ok: _ok, ...failure } = outcome;
    connection.send({ type: 'requirements.install', name, state: 'failed', ...failure });
  }

  private requester(connection: IClientConnection): RequirementRequester {
    return { onServerMachine: isOnServerMachine(connection) };
  }
}
