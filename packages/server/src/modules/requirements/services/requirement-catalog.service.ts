import { Injectable } from '@nestjs/common';

import {
  GIT_HINT_DEFAULT,
  GIT_STUBS,
  GIT_HINTS,
  NODE_MISSING_HINT,
  NODE_NOT_RUNNING_HINT,
  NODE_OUTDATED_HINT,
  NODE_VERSION_MANAGER_DEFAULT,
  NODE_VERSION_MANAGERS,
  PNPM_MISSING_HINT_DEFAULT,
  PNPM_MISSING_HINTS,
  PNPM_NOT_RUNNING_HINT,
  PNPM_OUTDATED_HINT,
  REQUIREMENT_INSTALLERS,
  type GitStub,
  type RequirementHint,
  type RequirementInstaller,
} from '../constants/requirements.constant.js';


/** What this system offers for a missing requirement: the installs it can start and what to tell about each tool. */
@Injectable()
export class RequirementCatalogService {
  platform(): NodeJS.Platform {
    return process.platform;
  }

  installers(): readonly RequirementInstaller[] {
    return REQUIREMENT_INSTALLERS[this.platform()] ?? [];
  }

  /** The stub `git` of this platform, if it has one. */
  gitStub(): GitStub | undefined {
    return GIT_STUBS[this.platform()];
  }

  gitHint(): RequirementHint {
    return (GIT_HINTS[this.platform()] ?? GIT_HINT_DEFAULT)();
  }

  nodeMissingHint(): RequirementHint {
    return NODE_MISSING_HINT();
  }

  nodeNotRunningHint(): RequirementHint {
    return NODE_NOT_RUNNING_HINT();
  }

  nodeOutdatedHint(version: string): RequirementHint {
    return NODE_OUTDATED_HINT(version, NODE_VERSION_MANAGERS[this.platform()] ?? NODE_VERSION_MANAGER_DEFAULT);
  }

  pnpmMissingHint(): RequirementHint {
    return (PNPM_MISSING_HINTS[this.platform()] ?? PNPM_MISSING_HINT_DEFAULT)();
  }

  pnpmNotRunningHint(): RequirementHint {
    return PNPM_NOT_RUNNING_HINT();
  }

  pnpmOutdatedHint(version: string): RequirementHint {
    return PNPM_OUTDATED_HINT(version);
  }
}
