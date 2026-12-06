import { Logger } from '@nestjs/common';
import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';

import type { SavedSettings } from '../models/resolved-setting.model.js';


/** How long the read waits for another process that writes the database. */
const BUSY_TIMEOUT_MS = 5_000;

/**
 * The settings saved in the database, read straight from the file, so a setting is known before the database module opens it. Empty while the
 * database or its table does not exist yet, as on the first start, and when the file cannot be read, which is logged.
 */
export function readSavedSettings(databasePath: string): SavedSettings {
  if (!existsSync(databasePath)) {
    return {};
  }
  let database: Database.Database | undefined;
  try {
    database = new Database(databasePath, { readonly: true, fileMustExist: true, timeout: BUSY_TIMEOUT_MS });
    if (!database.prepare('SELECT 1 FROM "sqlite_master" WHERE "type" = \'table\' AND "name" = \'setting\'').get()) {
      return {};
    }
    const rows = database.prepare('SELECT "key", "value" FROM "setting"').all() as { key: string; value: string }[];
    const saved: Record<string, unknown> = {};
    for (const { key, value } of rows) {
      try {
        saved[key] = JSON.parse(value);
      } catch {
        // A value that is not JSON is logged by the settings store once the server runs.
      }
    }
    return saved;
  } catch (error) {
    new Logger('Settings').error(`saved_settings_unreadable: ${error instanceof Error ? error.message : String(error)}; starting without the settings saved for a restart`);
    return {};
  } finally {
    database?.close();
  }
}
