import { Module } from '@nestjs/common';

import { AgentModule } from '../agent/agent.module.js';
import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { WorkspaceModule } from '../workspace/workspace.module.js';

import { GitProjectRepositoryAdapter } from './adapters/git-project-repository.adapter.js';
import { LocalProjectTemplatesAdapter } from './adapters/local-project-templates.adapter.js';
import { ShellProjectSetupAdapter } from './adapters/shell-project-setup.adapter.js';
import { SqliteProjectSettingsAdapter } from './adapters/sqlite-project-settings.adapter.js';
import { IProjectRepositoryPort } from './ports/project-repository.port.js';
import { IProjectSettingsPort } from './ports/project-settings.port.js';
import { IProjectSetupPort } from './ports/project-setup.port.js';
import { IProjectTemplatesPort } from './ports/project-templates.port.js';
import { IProjectsChangeNotifierPort } from './ports/projects-change-notifier.port.js';
import { ProjectsChangeNotifierService } from './services/projects-change-notifier.service.js';
import { CreateProjectFromTemplateUseCase } from './use-cases/create-project-from-template.use-case.js';


@Module({
  imports: [AgentModule, ChildProcessesModule, DatabaseModule, WorkspaceModule],
  providers: [
    { provide: IProjectTemplatesPort, useClass: LocalProjectTemplatesAdapter },
    { provide: IProjectRepositoryPort, useClass: GitProjectRepositoryAdapter },
    { provide: IProjectSetupPort, useClass: ShellProjectSetupAdapter },
    { provide: IProjectSettingsPort, useClass: SqliteProjectSettingsAdapter },
    { provide: IProjectsChangeNotifierPort, useClass: ProjectsChangeNotifierService },
    CreateProjectFromTemplateUseCase,
  ],
  exports: [IProjectSettingsPort, IProjectsChangeNotifierPort, CreateProjectFromTemplateUseCase],
})
export class ProjectsModule {}
