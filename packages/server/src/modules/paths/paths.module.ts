import { Module } from '@nestjs/common';

import { RuntimeSettingsModule } from '../settings/runtime-settings.module.js';

import { LoginShellSourceAdapter } from './adapters/login-shell-source.adapter.js';
import { WindowsRegistryShellSourceAdapter } from './adapters/windows-registry-shell-source.adapter.js';
import { IUserShellSourcePort } from './ports/user-shell-source.port.js';
import { IUserShellPort } from './ports/user-shell.port.js';
import { DataDirectoryService } from './services/data-directory.service.js';
import { ServerEnvironmentService } from './services/server-environment.service.js';
import { UserShellService } from './services/user-shell.service.js';
import { WorkspaceDirectoryService } from './services/workspace-directory.service.js';


@Module({
  imports: [RuntimeSettingsModule],
  providers: [
    DataDirectoryService,
    ServerEnvironmentService,
    WorkspaceDirectoryService,
    {
      provide: IUserShellSourcePort,
      inject: [DataDirectoryService],
      useFactory: (dataDirectory: DataDirectoryService): IUserShellSourcePort =>
        (process.platform === 'win32' ? new WindowsRegistryShellSourceAdapter() : new LoginShellSourceAdapter(dataDirectory)),
    },
    { provide: IUserShellPort, useClass: UserShellService },
  ],
  exports: [DataDirectoryService, ServerEnvironmentService, WorkspaceDirectoryService, IUserShellPort],
})
export class PathsModule {}
