import type { RequirementInstallName } from '@agent-remote-control/protocol/requirements';
import { failureOf, type Failure } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { RequirementCatalogService } from '../services/requirement-catalog.service.js';


export type InstallRequirementOutcome = { readonly ok: true } | ({ readonly ok: false } & Failure);

const ERROR_OUTPUT_CHARS = 300;

/**
 * Starts the install of a missing requirement with the installer this system offers for it. `xcode-select --install`
 * returns once macOS has opened its own installer window, which the user finishes there; `git` is on the `PATH` after
 * that, found by checking again.
 */
@Injectable()
export class InstallRequirementUseCase {
  private readonly logger = new Logger(InstallRequirementUseCase.name);

  constructor(
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly catalog: RequirementCatalogService,
  ) {}

  async execute(name: RequirementInstallName): Promise<InstallRequirementOutcome> {
    const installer = this.catalog.installers().find(candidate => candidate.name === name);
    if (installer === undefined) {
      return { ok: false, ...failureOf('requirement.unavailable') };
    }
    this.logger.log(`[Requirement Install] ${name}`);
    try {
      const { exitCode, output } = await this.processRunner.run(installer.command, installer.args);
      return exitCode === 0
        ? { ok: true }
        : { ok: false, ...(output.trim() ? { error: output.trim().slice(-ERROR_OUTPUT_CHARS) } : failureOf('requirement.installerStopped', { code: exitCode })) };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
}
