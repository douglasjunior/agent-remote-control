import { Module } from '@nestjs/common';

import { LoginShellPathSourceAdapter } from './adapters/login-shell-path-source.adapter.js';
import { WindowsRegistryPathSourceAdapter } from './adapters/windows-registry-path-source.adapter.js';
import { IUserPathSourcePort } from './ports/user-path-source.port.js';
import { IUserPathPort } from './ports/user-path.port.js';
import { AgentToolsDirectoryService } from './services/agent-tools-directory.service.js';
import { DataDirectoryService } from './services/data-directory.service.js';
import { ServerEnvironmentService } from './services/server-environment.service.js';
import { UserPathService } from './services/user-path.service.js';
import { WorkspaceDirectoryService } from './services/workspace-directory.service.js';


@Module({
  providers: [
    AgentToolsDirectoryService,
    DataDirectoryService,
    ServerEnvironmentService,
    WorkspaceDirectoryService,
    {
      provide: IUserPathSourcePort,
      useFactory: (): IUserPathSourcePort => (process.platform === 'win32' ? new WindowsRegistryPathSourceAdapter() : new LoginShellPathSourceAdapter()),
    },
    { provide: IUserPathPort, useClass: UserPathService },
  ],
  exports: [AgentToolsDirectoryService, DataDirectoryService, ServerEnvironmentService, WorkspaceDirectoryService, IUserPathPort],
})
export class PathsModule {}
