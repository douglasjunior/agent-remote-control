import { Module } from '@nestjs/common';

import { PathsModule } from '../paths/paths.module.js';
import { SettingsModule } from '../settings/settings.module.js';

import { DetachedSupervisorAdapter } from './adapters/detached-supervisor.adapter.js';
import { ProcessIpcSupervisorAdapter } from './adapters/process-ipc-supervisor.adapter.js';
import { IServerRestartPort } from './ports/server-restart.port.js';
import { ISupervisorPort } from './ports/supervisor.port.js';
import { HostSupervisorService } from './services/host-supervisor.service.js';


/** The only module that touches `process.send`: an IPC channel exists when an app started the server with `fork`. */
@Module({
  imports: [PathsModule, SettingsModule],
  providers: [
    {
      provide: ISupervisorPort,
      useFactory: (): ISupervisorPort => (typeof process.send === 'function' ? new ProcessIpcSupervisorAdapter(process) : new DetachedSupervisorAdapter()),
    },
    HostSupervisorService,
    { provide: IServerRestartPort, useExisting: HostSupervisorService },
  ],
  exports: [ISupervisorPort, IServerRestartPort, HostSupervisorService],
})
export class HostSupervisorModule {}
