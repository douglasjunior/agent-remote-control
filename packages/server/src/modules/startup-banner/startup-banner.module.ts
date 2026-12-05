import { Module } from '@nestjs/common';

import { AccessTokenModule } from '../access-token/access-token.module.js';
import { PathsModule } from '../paths/paths.module.js';

import { OsLanAddressAdapter } from './adapters/os-lan-address.adapter.js';
import { ProcessTerminalAdapter } from './adapters/process-terminal.adapter.js';
import { ILanAddressPort } from './ports/lan-address.port.js';
import { ITerminalPort } from './ports/terminal.port.js';
import { StartupBannerService } from './services/startup-banner.service.js';


@Module({
  imports: [AccessTokenModule, PathsModule],
  providers: [
    { provide: ITerminalPort, useClass: ProcessTerminalAdapter },
    { provide: ILanAddressPort, useClass: OsLanAddressAdapter },
    StartupBannerService,
  ],
  exports: [StartupBannerService],
})
export class StartupBannerModule {}
