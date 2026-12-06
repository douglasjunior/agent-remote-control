import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { PathsModule } from '../paths/paths.module.js';

import { NodeSettingChecksAdapter } from './adapters/node-setting-checks.adapter.js';
import { SqliteSettingsStoreAdapter } from './adapters/sqlite-settings-store.adapter.js';
import { ISettingChecksPort } from './ports/setting-checks.port.js';
import { ISettingsChangeNotifierPort } from './ports/settings-change-notifier.port.js';
import { ISettingsStorePort } from './ports/settings-store.port.js';
import { RuntimeSettingsModule } from './runtime-settings.module.js';
import { SettingsChangeNotifierService } from './services/settings-change-notifier.service.js';
import { ChangeSettingsUseCase } from './use-cases/change-settings.use-case.js';
import { GetSettingsUseCase } from './use-cases/get-settings.use-case.js';


@Module({
  imports: [DatabaseModule, PathsModule, RuntimeSettingsModule],
  providers: [
    { provide: ISettingsStorePort, useClass: SqliteSettingsStoreAdapter },
    { provide: ISettingChecksPort, useClass: NodeSettingChecksAdapter },
    { provide: ISettingsChangeNotifierPort, useClass: SettingsChangeNotifierService },
    GetSettingsUseCase,
    ChangeSettingsUseCase,
  ],
  exports: [RuntimeSettingsModule, ISettingsChangeNotifierPort, GetSettingsUseCase, ChangeSettingsUseCase],
})
export class SettingsModule {}
