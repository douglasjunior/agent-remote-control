import { Module } from '@nestjs/common';

import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { StorageModule } from '../storage/storage.module.js';

import { PathGitAvailabilityAdapter } from './adapters/path-git-availability.adapter.js';
import { IGitAvailabilityPort } from './ports/git-availability.port.js';
import { RequirementCatalogService } from './services/requirement-catalog.service.js';
import { CheckRequirementsUseCase } from './use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from './use-cases/install-requirement.use-case.js';


@Module({
  imports: [ChildProcessesModule, PathsModule, StorageModule],
  providers: [
    RequirementCatalogService,
    CheckRequirementsUseCase,
    InstallRequirementUseCase,
    { provide: IGitAvailabilityPort, useClass: PathGitAvailabilityAdapter },
  ],
  exports: [IGitAvailabilityPort, CheckRequirementsUseCase, InstallRequirementUseCase],
})
export class RequirementsModule {}
