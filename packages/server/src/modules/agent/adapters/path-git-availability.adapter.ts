import { Inject, Injectable } from '@nestjs/common';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import type { IGitAvailabilityPort } from '../ports/git-availability.port.js';
import { RequirementCatalogService } from '../services/requirement-catalog.service.js';


const PROBE_TIMEOUT_MS = 10_000;

/** A `git` on the `PATH`, and the probe of the platform succeeding where its `git` may be a stub (macOS). */
@Injectable()
export class PathGitAvailabilityAdapter implements IGitAvailabilityPort {
  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly catalog: RequirementCatalogService,
  ) {}

  async isAvailable(): Promise<boolean> {
    if (!this.fileSystem.isInPath('git')) {
      return false;
    }
    const probe = this.catalog.gitProbe();
    return probe === undefined || (await this.processRunner.run(probe.command, probe.args, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })).exitCode === 0;
  }
}
