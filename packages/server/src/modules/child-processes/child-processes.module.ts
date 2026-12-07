import { Module } from '@nestjs/common';

import { SettingsModule } from '../settings/settings.module.js';

import { IChildEnvironmentPort } from './ports/child-environment.port.js';
import { IChildProcessRegistryPort } from './ports/child-process-registry.port.js';
import { IChildSpawnerPort } from './ports/child-spawner.port.js';
import { ChildEnvironmentService } from './services/child-environment.service.js';
import { ChildProcessRegistryService } from './services/child-process-registry.service.js';
import { ChildSpawnerService } from './services/child-spawner.service.js';


@Module({
  imports: [SettingsModule],
  providers: [
    { provide: IChildEnvironmentPort, useClass: ChildEnvironmentService },
    { provide: IChildProcessRegistryPort, useClass: ChildProcessRegistryService },
    { provide: IChildSpawnerPort, useClass: ChildSpawnerService },
  ],
  exports: [IChildEnvironmentPort, IChildProcessRegistryPort, IChildSpawnerPort],
})
export class ChildProcessesModule {}
