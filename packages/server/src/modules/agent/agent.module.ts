import { Module } from '@nestjs/common';

import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { StorageModule } from '../storage/storage.module.js';

import { AcpAgentPortFactoryAdapter } from './adapters/acp-agent-port-factory.adapter.js';
import { CliAgentAuthAdapter } from './adapters/cli-agent-auth.adapter.js';
import { PathAgentCliResolverAdapter } from './adapters/path-agent-cli-resolver.adapter.js';
import { PathGitAvailabilityAdapter } from './adapters/path-git-availability.adapter.js';
import { IAgentAuthPort } from './ports/agent-auth.port.js';
import { IAgentCliResolverPort } from './ports/agent-cli-resolver.port.js';
import { IAgentPortFactory } from './ports/agent-port-factory.port.js';
import { IGitAvailabilityPort } from './ports/git-availability.port.js';
import { AgentAuthConfigService } from './services/agent-auth-config.service.js';
import { RequirementCatalogService } from './services/requirement-catalog.service.js';
import { WindowsShimService } from './services/windows-shim.service.js';
import { CheckRequirementsUseCase } from './use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from './use-cases/install-requirement.use-case.js';
import { ListAgentAvailabilityUseCase } from './use-cases/list-agent-availability.use-case.js';


@Module({
  imports: [ChildProcessesModule, PathsModule, SettingsModule, StorageModule],
  providers: [
    AgentAuthConfigService,
    RequirementCatalogService,
    WindowsShimService,
    CheckRequirementsUseCase,
    InstallRequirementUseCase,
    ListAgentAvailabilityUseCase,
    {
      provide: IGitAvailabilityPort,
      useClass: PathGitAvailabilityAdapter,
    },
    {
      provide: IAgentCliResolverPort,
      useClass: PathAgentCliResolverAdapter,
    },
    {
      provide: IAgentAuthPort,
      useClass: CliAgentAuthAdapter,
    },
    {
      provide: IAgentPortFactory,
      useClass: AcpAgentPortFactoryAdapter,
    },
  ],
  exports: [IAgentAuthPort, IAgentPortFactory, IGitAvailabilityPort, CheckRequirementsUseCase, InstallRequirementUseCase, ListAgentAvailabilityUseCase],
})
export class AgentModule {}
