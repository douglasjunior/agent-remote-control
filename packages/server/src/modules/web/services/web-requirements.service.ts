import type { RequirementInstallName } from '@agent-remote-control/protocol/requirements';
import { failureOf } from '@agent-remote-control/protocol/server-message';
import { Injectable } from '@nestjs/common';

import { CheckRequirementsUseCase } from '../../agent/use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from '../../agent/use-cases/install-requirement.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';


/**
 * What the first run checks on the machine, and the install it offers for it; both answer the asking connection only.
 * An installer opens its window on this machine, so a page on another device (over remote access or the network) is
 * offered none and may start none.
 */
@Injectable()
export class WebRequirementsService {
  constructor(
    private readonly checkRequirements: CheckRequirementsUseCase,
    private readonly installRequirement: InstallRequirementUseCase,
  ) {}

  async get(connection: IClientConnection, refresh = false): Promise<void> {
    const report = await this.checkRequirements.execute({ refresh });
    connection.send({ type: 'requirements', ...report, installable: this.onThisMachine(connection) ? report.installable : [] });
  }

  async install(connection: IClientConnection, name: RequirementInstallName): Promise<void> {
    if (!this.onThisMachine(connection)) {
      connection.send({ type: 'requirements.install', name, state: 'failed', ...failureOf('requirement.notOnThisMachine') });
      return;
    }
    const outcome = await this.installRequirement.execute(name);
    if (outcome.ok) {
      connection.send({ type: 'requirements.install', name, state: 'started' });
      return;
    }
    const { ok: _ok, ...failure } = outcome;
    connection.send({ type: 'requirements.install', name, state: 'failed', ...failure });
  }

  private onThisMachine(connection: IClientConnection): boolean {
    return !connection.viaRemote && !connection.fromNetwork;
  }
}
