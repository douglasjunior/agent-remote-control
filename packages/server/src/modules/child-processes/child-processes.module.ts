import { Module } from '@nestjs/common';

import { PathsModule } from '../paths/paths.module.js';
import { SettingsModule } from '../settings/settings.module.js';

import { ManagedProcessRunnerAdapter } from './adapters/managed-process-runner.adapter.js';
import { IChildEnvironmentPort } from './ports/child-environment.port.js';
import { IChildProcessRegistryPort } from './ports/child-process-registry.port.js';
import { IChildSpawnerPort } from './ports/child-spawner.port.js';
import { IProcessRunnerPort } from './ports/process-runner.port.js';
import { ChildEnvironmentService } from './services/child-environment.service.js';
import { ChildProcessRegistryService } from './services/child-process-registry.service.js';
import { ChildSpawnerService } from './services/child-spawner.service.js';


@Module({
  imports: [PathsModule, SettingsModule],
  providers: [
    { provide: IChildEnvironmentPort, useClass: ChildEnvironmentService },
    { provide: IChildProcessRegistryPort, useClass: ChildProcessRegistryService },
    { provide: IChildSpawnerPort, useClass: ChildSpawnerService },
    { provide: IProcessRunnerPort, useClass: ManagedProcessRunnerAdapter },
  ],
  exports: [IChildEnvironmentPort, IChildProcessRegistryPort, IChildSpawnerPort, IProcessRunnerPort],
})
export class ChildProcessesModule {}
