import type { SettingKey, SettingValues } from '@agent-remote-control/protocol/settings';
import { Injectable, Logger } from '@nestjs/common';

import { SETTING_KEYS, SETTINGS_CATALOG } from '../constants/settings-catalog.constant.js';
import type { ResolvedSetting, SavedSettings } from '../models/resolved-setting.model.js';
import type { SettingDefinition } from '../models/setting-definition.model.js';
import type { IRuntimeSettingsPort } from '../ports/runtime-settings.port.js';


const DIGITS = /^\d+$/;
const BOOLEANS: ReadonlyMap<string, boolean> = new Map([['true', true], ['false', false]]);

/**
 * Resolves each setting from the saved values it holds, which `RuntimeSettingsModule` loads before any provider reads
 * them and every change replaces, then from the environment variable, then from the catalog default. A setting that is
 * `envOnly`, or that `ARC_APP_MANAGED_SETTINGS` names, skips the saved values. A variable set to an empty text is a value for a text or a secret, which is how an empty `DISCORD_BOT_TOKEN` turns the bot off; for any other kind it
 * reads as unset. A value that does not parse is logged once and skipped.
 */
@Injectable()
export class RuntimeSettingsService implements IRuntimeSettingsPort {
  private readonly logger = new Logger(RuntimeSettingsService.name);
  private readonly reported = new Set<string>();
  private saved: SavedSettings = {};
  private readonly atStart = new Map<SettingKey, unknown>();
  private managed: { readonly raw: string; readonly keys: ReadonlySet<string> } = { raw: '', keys: new Set() };

  get<Key extends SettingKey>(key: Key): SettingValues[Key] {
    return this.resolve(key).value;
  }

  started<Key extends SettingKey>(key: Key): SettingValues[Key] {
    return this.atStart.has(key) ? this.atStart.get(key) as SettingValues[Key] : this.get(key);
  }

  resolve<Key extends SettingKey>(key: Key): ResolvedSetting<Key> {
    const definition: SettingDefinition<Key> = SETTINGS_CATALOG[key];
    if (!definition.envOnly && this.appManaged().has(key)) {
      return { value: this.fallback(key).value, source: 'app' };
    }
    if (!definition.envOnly && key in this.saved) {
      const saved = definition.schema.safeParse(this.saved[key]);
      if (saved.success) {
        return { value: saved.data, source: 'saved' };
      }
      this.reportOnce(`saved:${key}`, `setting_invalid: the saved ${key} is not valid; ignored`);
    }
    return this.fallback(key);
  }

  /** The value without the saved one: what applies once a saved value is reset. */
  fallback<Key extends SettingKey>(key: Key): ResolvedSetting<Key> {
    const definition: SettingDefinition<Key> = SETTINGS_CATALOG[key];
    const raw = process.env[definition.env];
    const fromEnv = raw === undefined ? undefined : this.parseEnv(definition, raw);
    return fromEnv === undefined ? { value: definition.defaultValue, source: 'default' } : { value: fromEnv, source: 'env' };
  }

  /**
   * The settings the app that runs the server (the desktop app) names in `ARC_APP_MANAGED_SETTINGS`: their variable or
   * default applies whatever was saved, since the app depends on them or changes them through its own flow.
   */
  private appManaged(): ReadonlySet<string> {
    const raw = this.fallback('ARC_APP_MANAGED_SETTINGS').value;
    if (raw !== this.managed.raw) {
      this.managed = { raw, keys: new Set(raw.split(',').map(key => key.trim())) };
    }
    return this.managed.keys;
  }

  replaceSaved(saved: SavedSettings): void {
    this.saved = saved;
  }

  /** Records the values the server started with, of the settings that apply on restart. */
  markStarted(): void {
    for (const key of SETTING_KEYS) {
      if (SETTINGS_CATALOG[key].apply === 'restart') {
        this.atStart.set(key, this.get(key));
      }
    }
  }

  /** The settings that apply on restart whose value changed since the server started. */
  pendingRestart(): SettingKey[] {
    return [...this.atStart].filter(([key, value]) => this.get(key) !== value).map(([key]) => key);
  }

  private parseEnv<Key extends SettingKey>(definition: SettingDefinition<Key>, raw: string): SettingValues[Key] | undefined {
    const text = raw.trim();
    const emptyIsValue = definition.kind === 'text' || definition.kind === 'secret';
    if (!text && !emptyIsValue) {
      return undefined;
    }
    const parsed = definition.schema.safeParse(this.coerce(definition, text));
    if (parsed.success) {
      return parsed.data;
    }
    const secret = definition.kind === 'secret';
    this.reportOnce(
      `env:${definition.env}:${secret ? '' : text}`,
      `setting_invalid: ${definition.env}${secret ? '' : `="${text}"`} is not valid; using ${secret ? 'the default' : JSON.stringify(definition.defaultValue)}`,
    );
    return undefined;
  }

  private coerce(definition: SettingDefinition, text: string): unknown {
    switch (definition.kind) {
      case 'boolean':
        return BOOLEANS.get(text.toLowerCase()) ?? text;
      case 'integer':
        return DIGITS.test(text) ? Number(text) : text;
      case 'choice':
        return text.toLowerCase();
      default:
        return text;
    }
  }

  private reportOnce(id: string, message: string): void {
    if (!this.reported.has(id)) {
      this.reported.add(id);
      this.logger.warn(message);
    }
  }
}
