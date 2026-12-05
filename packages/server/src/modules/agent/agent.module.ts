import { Module } from '@nestjs/common';

import { PathsModule } from '../paths/paths.module.js';
import { SettingsModule } from '../settings/settings.module.js';

import { AcpAgentPortFactoryAdapter } from './adapters/acp-agent-port-factory.adapter.js';
import { CliAgentAuthAdapter } from './adapters/cli-agent-auth.adapter.js';
import { NodeFileSystemAdapter } from './adapters/node-file-system.adapter.js';
import { NodeProcessRunnerAdapter } from './adapters/node-process-runner.adapter.js';
import { PathAgentCliResolverAdapter } from './adapters/path-agent-cli-resolver.adapter.js';
import { IAgentAuthPort } from './ports/agent-auth.port.js';
import { IAgentCliResolverPort } from './ports/agent-cli-resolver.port.js';
import { IAgentPortFactory } from './ports/agent-port-factory.port.js';
import { IFileSystemPort } from './ports/file-system.port.js';
import { IProcessRunnerPort } from './ports/process-runner.port.js';
import { AgentAuthConfigService } from './services/agent-auth-config.service.js';
import { CheckRequirementsUseCase } from './use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from './use-cases/install-requirement.use-case.js';
import { ListAgentAvailabilityUseCase } from './use-cases/list-agent-availability.use-case.js';


@Module({
  imports: [PathsModule, SettingsModule],
  providers: [
    AgentAuthConfigService,
    CheckRequirementsUseCase,
    InstallRequirementUseCase,
    ListAgentAvailabilityUseCase,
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
    {
      provide: IProcessRunnerPort,
      useClass: NodeProcessRunnerAdapter,
    },
    {
      provide: IFileSystemPort,
      useClass: NodeFileSystemAdapter,
    },
  ],
  exports: [IAgentAuthPort, IAgentPortFactory, IProcessRunnerPort, IFileSystemPort, CheckRequirementsUseCase, InstallRequirementUseCase, ListAgentAvailabilityUseCase],
})
export class AgentModule {}
