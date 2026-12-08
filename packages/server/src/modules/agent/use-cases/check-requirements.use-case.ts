import type { RequirementsReport } from '@agent-remote-control/protocol/requirements';
import { Inject, Injectable } from '@nestjs/common';

import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import type { RequirementRequester } from '../models/requirement-requester.model.js';
import { RequirementCatalogService } from '../services/requirement-catalog.service.js';


/**
 * What the server needs from the machine: `git`, which the projects and the task folders run, and the installers this
 * system offers for what is missing, to a page on the server's machine only. `refresh` reads the user's `PATH` again
 * first; otherwise a read still running from startup is awaited.
 */
@Injectable()
export class CheckRequirementsUseCase {
  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IUserPathPort) private readonly userPath: IUserPathPort,
    private readonly catalog: RequirementCatalogService,
  ) {}

  async execute({ refresh = false, onServerMachine }: RequirementRequester & { readonly refresh?: boolean }): Promise<RequirementsReport> {
    await (refresh ? this.userPath.refresh() : this.userPath.settled());
    if (this.fileSystem.isInPath('git')) {
      return { git: { ok: true }, installable: [] };
    }
    return {
      git: { ok: false, ...this.catalog.gitHint() },
      installable: onServerMachine ? this.catalog.installers().map(installer => installer.name) : [],
    };
  }
}
