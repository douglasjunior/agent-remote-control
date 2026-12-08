import { Module } from '@nestjs/common';

import { AccessTokenModule } from '../access-token/access-token.module.js';
import { HostSupervisorModule } from '../host-supervisor/host-supervisor.module.js';
import { ISupervisorPort } from '../host-supervisor/ports/supervisor.port.js';
import { PathsModule } from '../paths/paths.module.js';

import { OsLanAddressAdapter } from './adapters/os-lan-address.adapter.js';
import { ProcessTerminalAdapter } from './adapters/process-terminal.adapter.js';
import { TerminalWayInPresenterAdapter } from './adapters/terminal-way-in-presenter.adapter.js';
import { ILanAddressPort } from './ports/lan-address.port.js';
import { ITerminalPort } from './ports/terminal.port.js';
import { IWayInPresenterPort } from './ports/way-in-presenter.port.js';
import { WayInLinksService } from './services/way-in-links.service.js';
import { WayInService } from './services/way-in.service.js';
import { GetLanAccessUseCase } from './use-cases/get-lan-access.use-case.js';


/**
 * The banner goes to the terminal, where `docker logs` also shows it. Under an app that supervises the server the
 * server's output goes to a log file the token must stay out of, and the app's window signs in by itself and shows the
 * remote link, so no presenter runs.
 */
@Module({
  imports: [AccessTokenModule, HostSupervisorModule, PathsModule],
  providers: [
    { provide: ITerminalPort, useClass: ProcessTerminalAdapter },
    { provide: ILanAddressPort, useClass: OsLanAddressAdapter },
    TerminalWayInPresenterAdapter,
    {
      provide: IWayInPresenterPort,
      inject: [ISupervisorPort, TerminalWayInPresenterAdapter],
      useFactory: (supervisor: ISupervisorPort, terminal: IWayInPresenterPort): IWayInPresenterPort[] => (supervisor.attached ? [] : [terminal]),
    },
    WayInLinksService,
    WayInService,
    GetLanAccessUseCase,
  ],
  exports: [WayInService, GetLanAccessUseCase],
})
export class WayInModule {}
