import { Injectable } from '@nestjs/common';

import {
  GIT_HINT_DEFAULT,
  GIT_PROBES,
  GIT_HINTS,
  NODE_MISSING_HINT,
  NODE_NOT_RUNNING_HINT,
  NODE_OUTDATED_HINT,
  NODE_VERSION_MANAGER_DEFAULT,
  NODE_VERSION_MANAGERS,
  PNPM_MISSING_HINT,
  REQUIREMENT_INSTALLERS,
  type RequirementHint,
  type RequirementInstaller,
  type RequirementProbe,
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

  /** What must also run for the `git` on the `PATH` to count, on the platforms that need it. */
  gitProbe(): RequirementProbe | undefined {
    return GIT_PROBES[this.platform()];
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

  pnpmHint(): RequirementHint {
    return PNPM_MISSING_HINT();
  }
}
