import { Injectable } from '@nestjs/common';

import { GIT_HINT_DEFAULT, GIT_HINTS, REQUIREMENT_INSTALLERS, type GitHint, type RequirementInstaller } from '../constants/requirements.constant.js';


/** What this system offers for a missing requirement: the installs it can start and what to tell about `git`. */
@Injectable()
export class RequirementCatalogService {
  platform(): NodeJS.Platform {
    return process.platform;
  }

  installers(): readonly RequirementInstaller[] {
    return REQUIREMENT_INSTALLERS[this.platform()] ?? [];
  }

  gitHint(): GitHint {
    return (GIT_HINTS[this.platform()] ?? GIT_HINT_DEFAULT)();
  }
}
