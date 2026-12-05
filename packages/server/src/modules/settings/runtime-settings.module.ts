import { Module } from '@nestjs/common';

import { IRuntimeSettingsPort } from './ports/runtime-settings.port.js';
import { RuntimeSettingsService } from './services/runtime-settings.service.js';
import { loadBootSettings } from './utils/boot-settings.util.js';


/**
 * The resolution of the settings alone, loaded from the database file as the module is built. `PathsModule` reads
 * through it, so it depends on nothing, while `SettingsModule` adds the store, the checks and the changes on top of it.
 */
@Module({
  providers: [
    { provide: RuntimeSettingsService, useFactory: loadBootSettings },
    { provide: IRuntimeSettingsPort, useExisting: RuntimeSettingsService },
  ],
  exports: [RuntimeSettingsService, IRuntimeSettingsPort],
})
export class RuntimeSettingsModule {}
