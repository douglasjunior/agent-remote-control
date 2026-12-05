import type { SettingKey } from '@agent-remote-control/protocol/settings';
import Database from 'better-sqlite3';
import { existsSync } from 'node:fs';

import { SETTING_KEYS, SETTINGS_CATALOG } from '../constants/settings-catalog.constant.js';
import type { SavedSettings } from '../models/resolved-setting.model.js';


/** The value each variable had before a saved setting took its place, by variable name; undefined when it was unset. */
const variablesBeforeBoot = new Map<string, string | undefined>();

/**
 * The settings saved in the database, read straight from the file before Nest builds the modules. Empty while the
 * database or its table does not exist yet, as on the first start.
 */
export function readSavedSettings(databasePath: string): SavedSettings {
  if (!existsSync(databasePath)) {
    return {};
  }
  let database: Database.Database | undefined;
  try {
    database = new Database(databasePath, { readonly: true, fileMustExist: true });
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
  } catch {
    return {};
  } finally {
    database?.close();
  }
}

/**
 * Puts every saved setting that applies on restart into `process.env`, before any module reads it: the paths, the
 * port and the agent CLIs, which inherit the environment, all see the saved value, and it stays fixed until the next
 * start. An empty text removes the variable, so the server's default applies. Returns the keys applied.
 */
export function applySavedRestartSettings(saved: SavedSettings): SettingKey[] {
  const applied: SettingKey[] = [];
  for (const key of SETTING_KEYS) {
    const definition = SETTINGS_CATALOG[key];
    if (definition.apply !== 'restart' || definition.envOnly || !Object.hasOwn(saved, key)) {
      continue;
    }
    const parsed = definition.schema.safeParse(saved[key]);
    if (!parsed.success) {
      continue;
    }
    if (!variablesBeforeBoot.has(definition.env)) {
      variablesBeforeBoot.set(definition.env, process.env[definition.env]);
    }
    if (parsed.data === '') {
      delete process.env[definition.env];
    } else {
      process.env[definition.env] = String(parsed.data);
    }
    applied.push(key);
  }
  return applied;
}

/** The variable as the environment gave it, before a saved setting took its place, so a reset shows what applies next. */
export function environmentVariable(name: string): string | undefined {
  return variablesBeforeBoot.has(name) ? variablesBeforeBoot.get(name) : process.env[name];
}
