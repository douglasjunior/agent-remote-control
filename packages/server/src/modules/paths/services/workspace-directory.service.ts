import { Inject, Injectable } from '@nestjs/common';

import { resolveFromRepositoryRoot } from '../../../repository-root.util.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';


@Injectable()
export class WorkspaceDirectoryService {
  constructor(@Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort) {}

  /** `WORKSPACE_DIR`, or `workspaces/` at the repository root; a relative `WORKSPACE_DIR` starts from the repository root. */
  resolve(): string {
    return resolveFromRepositoryRoot(this.settings.started('WORKSPACE_DIR').trim() || 'workspaces');
  }
}
