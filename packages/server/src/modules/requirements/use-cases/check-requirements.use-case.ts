import type { RequirementCheck, RequirementsReport } from '@agent-remote-control/protocol/requirements';
import { Inject, Injectable } from '@nestjs/common';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { NODE_MINIMUM_MAJOR } from '../constants/requirements.constant.js';
import type { RequirementRequester } from '../models/requirement-requester.model.js';
import { IGitAvailabilityPort } from '../ports/git-availability.port.js';
import { RequirementCatalogService } from '../services/requirement-catalog.service.js';


const NODE_VERSION_TIMEOUT_MS = 10_000;

/**
 * The tools of the machine that the projects run, all of them from the user's `PATH`: `git` (the projects and the
 * task folders), Node.js of `NODE_MINIMUM_MAJOR` or newer and pnpm (the projects of the templates). The installers this
 * system offers for a missing `git` go to a page on the server's machine only. `refresh` reads the user's `PATH` again
 * first; otherwise a read still running from startup is awaited.
 */
@Injectable()
export class CheckRequirementsUseCase {
  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IUserPathPort) private readonly userPath: IUserPathPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    @Inject(IGitAvailabilityPort) private readonly git: IGitAvailabilityPort,
    private readonly catalog: RequirementCatalogService,
  ) {}

  async execute({ refresh = false, onServerMachine }: RequirementRequester & { readonly refresh?: boolean }): Promise<RequirementsReport> {
    await (refresh ? this.userPath.refresh() : this.userPath.settled());
    const git = await this.git.isAvailable() ? { ok: true } : { ok: false, ...this.catalog.gitHint() };
    return {
      git,
      node: await this.node(),
      pnpm: this.fileSystem.isInPath('pnpm') ? { ok: true } : { ok: false, ...this.catalog.pnpmHint() },
      installable: !git.ok && onServerMachine ? this.catalog.installers().map(installer => installer.name) : [],
    };
  }

  private async node(): Promise<RequirementCheck> {
    if (!this.fileSystem.isInPath('node')) {
      return { ok: false, ...this.catalog.nodeMissingHint() };
    }
    const version = await this.nodeVersion();
    if (version === undefined) {
      return { ok: false, ...this.catalog.nodeNotRunningHint() };
    }
    return Number(version.split('.')[0]) >= NODE_MINIMUM_MAJOR
      ? { ok: true, version }
      : { ok: false, version, ...this.catalog.nodeOutdatedHint(version) };
  }

  /** The `major.minor.patch` that `node --version` prints, or undefined when it does not run. */
  private async nodeVersion(): Promise<string | undefined> {
    try {
      const { exitCode, output } = await this.processRunner.run('node', ['--version'], { signal: AbortSignal.timeout(NODE_VERSION_TIMEOUT_MS) });
      return exitCode === 0 ? /^v?(\d+\.\d+\.\d+)/.exec(output.trim())?.[1] : undefined;
    } catch {
      return undefined;
    }
  }
}
