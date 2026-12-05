import { Module } from '@nestjs/common';

import { PathsModule } from '../paths/paths.module.js';
import { SettingsModule } from '../settings/settings.module.js';

import { AcpAgentPortFactoryAdapter } from './adapters/acp-agent-port-factory.adapter.js';
import { CliAgentAuthAdapter } from './adapters/cli-agent-auth.adapter.js';
import { NodeAgentInstallerAdapter } from './adapters/node-agent-installer.adapter.js';
import { NodeFileSystemAdapter } from './adapters/node-file-system.adapter.js';
import { NodeProcessRunnerAdapter } from './adapters/node-process-runner.adapter.js';
import { IAgentAuthPort } from './ports/agent-auth.port.js';
import { IAgentInstallerPort } from './ports/agent-installer.port.js';
import { IAgentPortFactory } from './ports/agent-port-factory.port.js';
import { IFileSystemPort } from './ports/file-system.port.js';
import { IProcessRunnerPort } from './ports/process-runner.port.js';
import { AgentAuthConfigService } from './services/agent-auth-config.service.js';
import { CheckRequirementsUseCase } from './use-cases/check-requirements.use-case.js';
import { InstallAgentUseCase } from './use-cases/install-agent.use-case.js';
import { InstallListedAgentsUseCase } from './use-cases/install-listed-agents.use-case.js';
import { InstallRequirementUseCase } from './use-cases/install-requirement.use-case.js';
import { ListAgentInstallsUseCase } from './use-cases/list-agent-installs.use-case.js';


@Module({
  imports: [PathsModule, SettingsModule],
  providers: [
    AgentAuthConfigService,
    InstallAgentUseCase,
    InstallListedAgentsUseCase,
    ListAgentInstallsUseCase,
    CheckRequirementsUseCase,
    InstallRequirementUseCase,
    {
      provide: IAgentInstallerPort,
      useClass: NodeAgentInstallerAdapter,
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
  exports: [IAgentAuthPort, IAgentPortFactory, IProcessRunnerPort, IFileSystemPort, InstallAgentUseCase, InstallListedAgentsUseCase, ListAgentInstallsUseCase, CheckRequirementsUseCase, InstallRequirementUseCase],
})
export class AgentModule {}
