import { Inject, Injectable } from '@nestjs/common';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import type { IGitAvailabilityPort } from '../ports/git-availability.port.js';
import { RequirementCatalogService } from '../services/requirement-catalog.service.js';


const PROBE_TIMEOUT_MS = 10_000;

/** The `git` the merged `PATH` resolves to; the stub of the platform counts only once its probe succeeds. */
@Injectable()
export class PathGitAvailabilityAdapter implements IGitAvailabilityPort {
  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IUserPathPort) private readonly userPath: IUserPathPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly catalog: RequirementCatalogService,
  ) {}

  async isAvailable(): Promise<boolean> {
    await this.userPath.settled();
    const git = this.fileSystem.resolveInPath('git');
    if (git === null) {
      return false;
    }
    const stub = this.catalog.gitStub();
    if (stub === undefined || git !== stub.path) {
      return true;
    }
    const { exitCode } = await this.processRunner.run(stub.probe.command, stub.probe.args, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });
    return exitCode === 0;
  }
}
