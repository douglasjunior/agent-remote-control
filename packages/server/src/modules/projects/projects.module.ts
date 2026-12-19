import { Module } from '@nestjs/common';

import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { DatabaseModule } from '../database/database.module.js';
import { RequirementsModule } from '../requirements/requirements.module.js';
import { WorkspaceModule } from '../workspace/workspace.module.js';

import { GitProjectRepositoryAdapter } from './adapters/git-project-repository.adapter.js';
import { LocalProjectTemplatesAdapter } from './adapters/local-project-templates.adapter.js';
import { ShellProjectSetupAdapter } from './adapters/shell-project-setup.adapter.js';
import { SqliteProjectPreviewAdapter } from './adapters/sqlite-project-preview.adapter.js';
import { SqliteProjectVariablesAdapter } from './adapters/sqlite-project-variables.adapter.js';
import { IProjectPreviewPort } from './ports/project-preview.port.js';
import { IProjectRepositoryPort } from './ports/project-repository.port.js';
import { IProjectSetupPort } from './ports/project-setup.port.js';
import { IProjectTemplatesPort } from './ports/project-templates.port.js';
import { IProjectVariablesPort } from './ports/project-variables.port.js';
import { AddVariableKeysUseCase } from './use-cases/add-variable-keys.use-case.js';
import { CreateProjectFromTemplateUseCase } from './use-cases/create-project-from-template.use-case.js';
import { EditPreviewCommandsUseCase } from './use-cases/edit-preview-commands.use-case.js';
import { ListVariableKeysUseCase } from './use-cases/list-variable-keys.use-case.js';
import { ReadProjectPreviewUseCase } from './use-cases/read-project-preview.use-case.js';
import { ReadProjectVariablesUseCase } from './use-cases/read-project-variables.use-case.js';
import { RecordProjectPreviewUseCase } from './use-cases/record-project-preview.use-case.js';
import { SaveProjectVariablesUseCase } from './use-cases/save-project-variables.use-case.js';


@Module({
  imports: [ChildProcessesModule, DatabaseModule, RequirementsModule, WorkspaceModule],
  providers: [
    { provide: IProjectTemplatesPort, useClass: LocalProjectTemplatesAdapter },
    { provide: IProjectRepositoryPort, useClass: GitProjectRepositoryAdapter },
    { provide: IProjectSetupPort, useClass: ShellProjectSetupAdapter },
    { provide: IProjectPreviewPort, useClass: SqliteProjectPreviewAdapter },
    { provide: IProjectVariablesPort, useClass: SqliteProjectVariablesAdapter },
    CreateProjectFromTemplateUseCase,
    ReadProjectPreviewUseCase,
    EditPreviewCommandsUseCase,
    RecordProjectPreviewUseCase,
    ReadProjectVariablesUseCase,
    SaveProjectVariablesUseCase,
    ListVariableKeysUseCase,
    AddVariableKeysUseCase,
  ],
  exports: [
    IProjectPreviewPort,
    IProjectVariablesPort,
    CreateProjectFromTemplateUseCase,
    ReadProjectPreviewUseCase,
    EditPreviewCommandsUseCase,
    RecordProjectPreviewUseCase,
    ReadProjectVariablesUseCase,
    SaveProjectVariablesUseCase,
    ListVariableKeysUseCase,
    AddVariableKeysUseCase,
  ],
})
export class ProjectsModule {}
