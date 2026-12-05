import type { RequirementsReport } from '@agent-remote-control/protocol/requirements';
import { Inject, Injectable } from '@nestjs/common';

import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IFileSystemPort } from '../ports/file-system.port.js';


const GIT_HINTS: Readonly<Partial<Record<NodeJS.Platform, string>>> = {
  darwin: 'Git comes with the Xcode Command Line Tools.',
  win32: 'Install Git for Windows from https://git-scm.com/download/win, then check again.',
};

const GIT_HINT_DEFAULT = 'Install git with your system package manager, then check again.';

/** What the server needs from the machine: `git`, which the projects and the task folders run. `refresh` reads the user's `PATH` again first; otherwise a read still running from startup is awaited. */
@Injectable()
export class CheckRequirementsUseCase {
  platform: NodeJS.Platform = process.platform;

  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IUserPathPort) private readonly userPath: IUserPathPort,
  ) {}

  async execute({ refresh = false }: { readonly refresh?: boolean } = {}): Promise<RequirementsReport> {
    await (refresh ? this.userPath.refresh() : this.userPath.settled());
    if (this.fileSystem.isInPath('git')) {
      return { git: { ok: true }, installable: [] };
    }
    return {
      git: { ok: false, hint: GIT_HINTS[this.platform] ?? GIT_HINT_DEFAULT },
      installable: this.platform === 'darwin' ? ['xcode-clt'] : [],
    };
  }
}
