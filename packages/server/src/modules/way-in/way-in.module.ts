import { Module } from '@nestjs/common';

import { AccessTokenModule } from '../access-token/access-token.module.js';
import { HostSupervisorModule } from '../host-supervisor/host-supervisor.module.js';
import { ISupervisorPort } from '../host-supervisor/ports/supervisor.port.js';
import { PathsModule } from '../paths/paths.module.js';

import { OsLanAddressAdapter } from './adapters/os-lan-address.adapter.js';
import { ProcessTerminalAdapter } from './adapters/process-terminal.adapter.js';
import { SupervisorWayInPresenterAdapter } from './adapters/supervisor-way-in-presenter.adapter.js';
import { TerminalWayInPresenterAdapter } from './adapters/terminal-way-in-presenter.adapter.js';
import { ILanAddressPort } from './ports/lan-address.port.js';
import { ITerminalPort } from './ports/terminal.port.js';
import { IWayInPresenterPort } from './ports/way-in-presenter.port.js';
import { WayInService } from './services/way-in.service.js';


/**
 * Under an app that supervises the server, the app shows the way in, and the server's output goes to a log file the
 * token must stay out of, so only the supervisor presenter runs. Otherwise the banner goes to the terminal, where
 * `docker logs` also shows it.
 */
@Module({
  imports: [AccessTokenModule, HostSupervisorModule, PathsModule],
  providers: [
    { provide: ITerminalPort, useClass: ProcessTerminalAdapter },
    { provide: ILanAddressPort, useClass: OsLanAddressAdapter },
    TerminalWayInPresenterAdapter,
    SupervisorWayInPresenterAdapter,
    {
      provide: IWayInPresenterPort,
      inject: [ISupervisorPort, TerminalWayInPresenterAdapter, SupervisorWayInPresenterAdapter],
      useFactory: (supervisor: ISupervisorPort, terminal: IWayInPresenterPort, app: IWayInPresenterPort): IWayInPresenterPort[] =>
        (supervisor.attached ? [app] : [terminal]),
    },
    WayInService,
  ],
  exports: [WayInService],
})
export class WayInModule {}
