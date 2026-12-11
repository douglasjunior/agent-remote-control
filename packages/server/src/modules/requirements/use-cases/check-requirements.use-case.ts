import type { RequirementCheck, RequirementsReport } from '@agent-remote-control/protocol/requirements';
import { Inject, Injectable } from '@nestjs/common';
import { tmpdir } from 'node:os';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { IUserShellPort } from '../../child-processes/ports/user-shell.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { NODE_MINIMUM_MAJOR, PNPM_MINIMUM_MAJOR, type RequirementHint } from '../constants/requirements.constant.js';
import type { RequirementRequester } from '../models/requirement-requester.model.js';
import { IGitAvailabilityPort } from '../ports/git-availability.port.js';
import { RequirementCatalogService } from '../services/requirement-catalog.service.js';


const VERSION_TIMEOUT_MS = 10_000;

type VersionedTool = {
  readonly command: string;
  readonly minimumMajor: number;
  readonly missing: () => RequirementHint;
  readonly notRunning: () => RequirementHint;
  readonly outdated: (version: string) => RequirementHint;
};

/**
 * The tools of the machine that the projects run, all of them from the user's `PATH`: `git` (the projects and the
 * task folders), and Node.js and pnpm of their minimum majors (the projects of the templates). The installers this
 * system offers for a missing `git` go to a page on the server's machine only. `refresh` reads the user's `PATH` again
 * first; otherwise a read still running from startup is awaited.
 */
@Injectable()
export class CheckRequirementsUseCase {
  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IUserShellPort) private readonly userShell: IUserShellPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    @Inject(IGitAvailabilityPort) private readonly git: IGitAvailabilityPort,
    private readonly catalog: RequirementCatalogService,
  ) {}

  async execute({ refresh = false, onServerMachine }: RequirementRequester & { readonly refresh?: boolean }): Promise<RequirementsReport> {
    await (refresh ? this.userShell.refresh() : this.userShell.settled());
    const git = await this.git.isAvailable() ? { ok: true } : { ok: false, ...this.catalog.gitHint() };
    return {
      git,
      node: await this.versioned({
        command: 'node',
        minimumMajor: NODE_MINIMUM_MAJOR,
        missing: () => this.catalog.nodeMissingHint(),
        notRunning: () => this.catalog.nodeNotRunningHint(),
        outdated: version => this.catalog.nodeOutdatedHint(version),
      }),
      pnpm: await this.versioned({
        command: 'pnpm',
        minimumMajor: PNPM_MINIMUM_MAJOR,
        missing: () => this.catalog.pnpmMissingHint(),
        notRunning: () => this.catalog.pnpmNotRunningHint(),
        outdated: version => this.catalog.pnpmOutdatedHint(version),
      }),
      installable: !git.ok && onServerMachine ? this.catalog.installers().map(installer => installer.name) : [],
    };
  }

  private async versioned(tool: VersionedTool): Promise<RequirementCheck> {
    if (!this.fileSystem.isInPath(tool.command)) {
      return { ok: false, ...tool.missing() };
    }
    const version = await this.versionOf(tool.command);
    if (version === undefined) {
      return { ok: false, ...tool.notRunning() };
    }
    return Number(version.split('.')[0]) >= tool.minimumMajor
      ? { ok: true, version }
      : { ok: false, version, ...tool.outdated(version) };
  }

  /**
   * The `major.minor.patch` that `<command> --version` prints, or undefined when it does not run. It runs in a folder of
   * no project, so a version a project pins (`packageManager`, a version manager's file) does not answer for the machine.
   */
  private async versionOf(command: string): Promise<string | undefined> {
    const { exitCode, output } = await this.processRunner.run(command, ['--version'], { cwd: tmpdir(), signal: AbortSignal.timeout(VERSION_TIMEOUT_MS) });
    // The version is a line of its own, a SemVer with any pre-release or build suffix: a shim may print notes around it
    // (Corepack's download notice, say).
    return exitCode === 0 ? /^v?(\d+\.\d+\.\d+)(?:[-+][0-9A-Za-z.-]+)?\s*$/m.exec(output)?.[1] : undefined;
  }
}
