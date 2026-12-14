import { Module } from '@nestjs/common';

import { ChildProcessesModule } from '../child-processes/child-processes.module.js';
import { PathsModule } from '../paths/paths.module.js';
import { RequirementsModule } from '../requirements/requirements.module.js';
import { StorageModule } from '../storage/storage.module.js';

import { GitProjectAdapter } from './adapters/git-project.adapter.js';
import { GitTaskFoldersAdapter } from './adapters/git-task-folders.adapter.js';
import { LocalWorkspaceFileSearchAdapter } from './adapters/local-workspace-file-search.adapter.js';
import { LocalWorkspaceUploadAdapter } from './adapters/local-workspace-upload.adapter.js';
import { LocalWorkspaceAdapter } from './adapters/local-workspace.adapter.js';
import { NodeFileFingerprintAdapter } from './adapters/node-file-fingerprint.adapter.js';
import { NodeFolderWatchAdapter } from './adapters/node-folder-watch.adapter.js';
import { NodeWorkspaceCommandAdapter } from './adapters/node-workspace-command.adapter.js';
import { IFileFingerprintPort } from './ports/file-fingerprint.port.js';
import { IFolderWatchPort } from './ports/folder-watch.port.js';
import { IProjectFoldersChangeNotifierPort } from './ports/project-folders-change-notifier.port.js';
import { IProjectGitPort } from './ports/project-git.port.js';
import { ITaskFoldersChangeNotifierPort } from './ports/task-folders-change-notifier.port.js';
import { ITaskFoldersPort } from './ports/task-folders.port.js';
import { IWorkspaceCommandPort } from './ports/workspace-command.port.js';
import { IWorkspaceFileSearchPort } from './ports/workspace-file-search.port.js';
import { IWorkspaceUploadPort } from './ports/workspace-upload.port.js';
import { IWorkspacePort } from './ports/workspace.port.js';
import { ProjectFoldersWatchService } from './services/project-folders-watch.service.js';
import { ProjectTaskFolderConfigService } from './services/project-task-folder-config.service.js';
import { TaskFoldersChangeNotifierService } from './services/task-folders-change-notifier.service.js';


@Module({
  imports: [ChildProcessesModule, PathsModule, RequirementsModule, StorageModule],
  providers: [
    {
      provide: IWorkspacePort,
      useClass: LocalWorkspaceAdapter,
    },
    {
      provide: IWorkspaceFileSearchPort,
      useClass: LocalWorkspaceFileSearchAdapter,
    },
    {
      provide: IWorkspaceUploadPort,
      useClass: LocalWorkspaceUploadAdapter,
    },
    {
      provide: IWorkspaceCommandPort,
      useClass: NodeWorkspaceCommandAdapter,
    },
    {
      provide: ITaskFoldersPort,
      useClass: GitTaskFoldersAdapter,
    },
    {
      provide: IProjectGitPort,
      useClass: GitProjectAdapter,
    },
    {
      provide: IFolderWatchPort,
      useClass: NodeFolderWatchAdapter,
    },
    { provide: IFileFingerprintPort, useClass: NodeFileFingerprintAdapter },
    { provide: ITaskFoldersChangeNotifierPort, useClass: TaskFoldersChangeNotifierService },
    { provide: IProjectFoldersChangeNotifierPort, useClass: ProjectFoldersWatchService },
    ProjectTaskFolderConfigService,
  ],
  exports: [IWorkspacePort, IWorkspaceFileSearchPort, IWorkspaceUploadPort, ITaskFoldersPort, IProjectGitPort, ITaskFoldersChangeNotifierPort, IFileFingerprintPort, IProjectFoldersChangeNotifierPort],
})
export class WorkspaceModule {}
