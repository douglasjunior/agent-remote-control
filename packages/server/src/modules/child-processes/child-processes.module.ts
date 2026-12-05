import { Module } from '@nestjs/common';

import { SettingsModule } from '../settings/settings.module.js';

import { IChildEnvironmentPort } from './ports/child-environment.port.js';
import { ChildEnvironmentService } from './services/child-environment.service.js';


@Module({
  imports: [SettingsModule],
  providers: [{ provide: IChildEnvironmentPort, useClass: ChildEnvironmentService }],
  exports: [IChildEnvironmentPort],
})
export class ChildProcessesModule {}
