import { Inject, Injectable } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { AGENT_CLIS } from '../constants/agent-clis.constant.js';
import type { IAgentCliResolverPort } from '../ports/agent-cli-resolver.port.js';
import { WindowsShimService } from '../services/windows-shim.service.js';


/** Finds each agent's CLI as `AGENT_CLIS` describes it: the path chosen in its setting, else the first of its binaries on the `PATH`. */
@Injectable()
export class PathAgentCliResolverAdapter implements IAgentCliResolverPort {
  constructor(
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    private readonly shims: WindowsShimService,
  ) {}

  resolve(agentId: string): string | null {
    const cli = AGENT_CLIS[agentId];
    if (!cli) {
      return null;
    }
    const chosen = cli.pathSetting ? this.settings.get(cli.pathSetting) : '';
    if (chosen && this.fileSystem.isReadableFile(chosen)) {
      return chosen;
    }
    for (const binary of cli.binaries) {
      const path = this.fileSystem.resolveInPath(binary);
      if (path) {
        return cli.runsWithoutShell ? this.shims.runnable(path) : path;
      }
    }
    return null;
  }
}
