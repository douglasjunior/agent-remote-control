import { Module } from '@nestjs/common';

import { PathsModule } from '../paths/paths.module.js';
import { SettingsModule } from '../settings/settings.module.js';

import { AcpAgentPortFactoryAdapter } from './adapters/acp-agent-port-factory.adapter.js';
import { CliAgentAuthAdapter } from './adapters/cli-agent-auth.adapter.js';
import { CliAgentAvailabilityAdapter } from './adapters/cli-agent-availability.adapter.js';
import { NodeFileSystemAdapter } from './adapters/node-file-system.adapter.js';
import { NodeProcessRunnerAdapter } from './adapters/node-process-runner.adapter.js';
import { IAgentAuthPort } from './ports/agent-auth.port.js';
import { IAgentAvailabilityPort } from './ports/agent-availability.port.js';
import { IAgentPortFactory } from './ports/agent-port-factory.port.js';
import { IFileSystemPort } from './ports/file-system.port.js';
import { IProcessRunnerPort } from './ports/process-runner.port.js';
import { AgentAuthConfigService } from './services/agent-auth-config.service.js';
import { CheckRequirementsUseCase } from './use-cases/check-requirements.use-case.js';
import { InstallRequirementUseCase } from './use-cases/install-requirement.use-case.js';


@Module({
  imports: [PathsModule, SettingsModule],
  providers: [
    AgentAuthConfigService,
    CheckRequirementsUseCase,
    InstallRequirementUseCase,
    {
      provide: IAgentAvailabilityPort,
      useClass: CliAgentAvailabilityAdapter,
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
  exports: [IAgentAuthPort, IAgentAvailabilityPort, IAgentPortFactory, IProcessRunnerPort, IFileSystemPort, CheckRequirementsUseCase, InstallRequirementUseCase],
})
export class AgentModule {}
