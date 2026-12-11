import { Module } from '@nestjs/common';

import { PathsModule } from '../paths/paths.module.js';
import { DataDirectoryService } from '../paths/services/data-directory.service.js';
import { SettingsModule } from '../settings/settings.module.js';

import { LoginShellSourceAdapter } from './adapters/login-shell-source.adapter.js';
import { ManagedProcessRunnerAdapter } from './adapters/managed-process-runner.adapter.js';
import { WindowsRegistryShellSourceAdapter } from './adapters/windows-registry-shell-source.adapter.js';
import { IChildEnvironmentPort } from './ports/child-environment.port.js';
import { IChildProcessRegistryPort } from './ports/child-process-registry.port.js';
import { IChildSpawnerPort } from './ports/child-spawner.port.js';
import { IProcessRunnerPort } from './ports/process-runner.port.js';
import { IUserShellSourcePort } from './ports/user-shell-source.port.js';
import { IUserShellPort } from './ports/user-shell.port.js';
import { ChildEnvironmentService } from './services/child-environment.service.js';
import { ChildProcessRegistryService } from './services/child-process-registry.service.js';
import { ChildSpawnerService } from './services/child-spawner.service.js';
import { UserShellService } from './services/user-shell.service.js';


@Module({
  imports: [PathsModule, SettingsModule],
  providers: [
    { provide: IChildEnvironmentPort, useClass: ChildEnvironmentService },
    { provide: IChildProcessRegistryPort, useClass: ChildProcessRegistryService },
    { provide: IChildSpawnerPort, useClass: ChildSpawnerService },
    { provide: IProcessRunnerPort, useClass: ManagedProcessRunnerAdapter },
    {
      provide: IUserShellSourcePort,
      inject: [DataDirectoryService, IChildProcessRegistryPort],
      useFactory: (dataDirectory: DataDirectoryService, registry: IChildProcessRegistryPort): IUserShellSourcePort =>
        (process.platform === 'win32' ? new WindowsRegistryShellSourceAdapter() : new LoginShellSourceAdapter(dataDirectory, registry)),
    },
    { provide: IUserShellPort, useClass: UserShellService },
  ],
  exports: [IChildEnvironmentPort, IChildProcessRegistryPort, IChildSpawnerPort, IProcessRunnerPort, IUserShellPort],
})
export class ChildProcessesModule {}
