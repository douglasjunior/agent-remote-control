import { join } from 'node:path';

import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import { RuntimeSettingsService } from '../services/runtime-settings.service.js';

import { readSavedSettings } from './saved-settings-file.util.js';


/**
 * The settings as the server starts with them: the values saved in `DATA_DIR/arc.sqlite`, then the environment, then the
 * defaults. Modules that exist before the database opens (the paths, the port, the web channel) read through it.
 */
export function loadBootSettings(): RuntimeSettingsService {
  const settings = new RuntimeSettingsService();
  settings.replaceSaved(readSavedSettings(join(new DataDirectoryService().resolve(), 'arc.sqlite')));
  settings.markStarted();
  return settings;
}
