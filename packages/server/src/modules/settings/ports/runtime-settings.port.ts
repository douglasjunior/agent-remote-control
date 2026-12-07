import type { SettingKey, SettingValues } from '@agent-remote-control/protocol/settings';

import type { ResolvedSetting } from '../models/resolved-setting.model.js';


/**
 * The value each setting takes now: the one saved from the web interface, else its environment variable, else its
 * default; an `envOnly` setting, or one `ARC_APP_MANAGED_SETTINGS` names, skips the saved value. Read it whenever the value is used, so a saved change applies to the next use.
 */
export interface IRuntimeSettingsPort {
  get<Key extends SettingKey>(key: Key): SettingValues[Key];
  resolve<Key extends SettingKey>(key: Key): ResolvedSetting<Key>;
  /**
   * The value the server started with. A setting that applies on restart keeps it until the next start, however
   * often it is saved; any other setting reads as `get` does.
   */
  started<Key extends SettingKey>(key: Key): SettingValues[Key];
}

export const IRuntimeSettingsPort = Symbol('IRuntimeSettingsPort');
