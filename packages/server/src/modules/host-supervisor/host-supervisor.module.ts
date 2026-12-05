import { Module } from '@nestjs/common';

import { DetachedSupervisorAdapter } from './adapters/detached-supervisor.adapter.js';
import { ProcessIpcSupervisorAdapter } from './adapters/process-ipc-supervisor.adapter.js';
import { ISupervisorPort } from './ports/supervisor.port.js';
import { HostSupervisorService } from './services/host-supervisor.service.js';


/** The only module that touches `process.send`: an IPC channel exists when an app started the server with `fork`. */
@Module({
  providers: [
    {
      provide: ISupervisorPort,
      useFactory: (): ISupervisorPort => (typeof process.send === 'function' ? new ProcessIpcSupervisorAdapter(process) : new DetachedSupervisorAdapter()),
    },
    HostSupervisorService,
  ],
  exports: [ISupervisorPort, HostSupervisorService],
})
export class HostSupervisorModule {}
