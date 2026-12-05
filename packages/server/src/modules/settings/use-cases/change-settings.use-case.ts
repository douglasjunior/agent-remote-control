import type { SettingKey, SettingValues } from '@agent-remote-control/protocol/settings';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { SETTINGS_CATALOG } from '../constants/settings-catalog.constant.js';
import { ISettingChecksPort } from '../ports/setting-checks.port.js';
import { ISettingsChangeNotifierPort } from '../ports/settings-change-notifier.port.js';
import { ISettingsStorePort } from '../ports/settings-store.port.js';
import { RuntimeSettingsService } from '../services/runtime-settings.service.js';


export type SettingsChange = {
  /** The values to save, by key, checked against the catalog. */
  readonly values?: Readonly<Record<string, unknown>>;
  /** The keys whose saved value is removed, so the environment variable or the default applies again. */
  readonly reset?: readonly string[];
};

export type SettingsChangeResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

/** Who asks for the change. */
export type SettingsChangeContext = {
  /** The page's origin when it is another origin than the server's, which `WEB_ALLOWED_ORIGINS` lets in. */
  readonly crossOrigin?: string;
  /** The port the server listens on now, which is not free because this server holds it. */
  readonly listeningPort?: number;
};

/**
 * Saves a change whole or not at all, applies it to the running server and tells the modules that act on the settings
 * whose value changed. Values are never logged, since some are secrets.
 */
@Injectable()
export class ChangeSettingsUseCase {
  private readonly logger = new Logger(ChangeSettingsUseCase.name);

  constructor(
    @Inject(ISettingsStorePort) private readonly store: ISettingsStorePort,
    private readonly runtime: RuntimeSettingsService,
    @Inject(ISettingsChangeNotifierPort) private readonly notifier: ISettingsChangeNotifierPort,
    @Inject(ISettingChecksPort) private readonly checks: ISettingChecksPort,
  ) {}

  async execute({ values = {}, reset = [] }: SettingsChange, context: SettingsChangeContext = {}): Promise<SettingsChangeResult> {
    const unknown = [...Object.keys(values), ...reset].find(key => !this.isKey(key));
    if (unknown !== undefined) {
      return { ok: false, error: `Unknown setting: ${unknown}` };
    }
    const envOnly = [...Object.keys(values), ...reset].find(key => SETTINGS_CATALOG[key as SettingKey].envOnly);
    if (envOnly !== undefined) {
      return { ok: false, error: `${envOnly} can only be set with its environment variable` };
    }
    const both = reset.find(key => key in values);
    if (both !== undefined) {
      return { ok: false, error: `${both} cannot be changed and reset at once` };
    }
    const parsed: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      const result = SETTINGS_CATALOG[key as SettingKey].schema.safeParse(value);
      if (!result.success) {
        return { ok: false, error: `${key}: ${result.error.issues[0].message}` };
      }
      parsed[key] = result.data;
    }
    const refusal = await this.lockOut(parsed, reset as SettingKey[], context);
    if (refusal) {
      return { ok: false, error: refusal };
    }
    const keys = [...Object.keys(parsed), ...reset] as SettingKey[];
    const before = new Map(keys.map(key => [key, this.runtime.get(key)]));
    this.runtime.replaceSaved(await this.store.save(parsed, reset));
    const changed = keys.filter(key => this.runtime.get(key) !== before.get(key));
    if (changed.length > 0) {
      this.logger.log(`[Settings Changed] ${changed.join(', ')}`);
      this.notifier.notify(changed);
    }
    return { ok: true };
  }

  /** Refuses a value that would leave the person without a way back in, or that the server could not start with. */
  private async lockOut(parsed: Readonly<Record<string, unknown>>, reset: readonly SettingKey[], context: SettingsChangeContext): Promise<string | undefined> {
    const next = <Key extends SettingKey>(key: Key): SettingValues[Key] => {
      if (Object.hasOwn(parsed, key)) {
        return parsed[key] as SettingValues[Key];
      }
      return reset.includes(key) ? this.runtime.fallback(key).value : this.runtime.get(key);
    };
    const touched = (key: SettingKey) => Object.hasOwn(parsed, key) || reset.includes(key);
    if (touched('WEB_ENABLED') && !next('WEB_ENABLED') && !(next('DISCORD_ENABLED') && next('DISCORD_BOT_TOKEN'))) {
      return 'WEB_ENABLED: turning the web interface off would leave no way in. Set up the Discord bot first';
    }
    if (touched('WEB_ALLOWED_ORIGINS') && context.crossOrigin) {
      const origins = next('WEB_ALLOWED_ORIGINS').split(',').map(origin => origin.trim().replace(/\/+$/, ''));
      if (!origins.includes(context.crossOrigin)) {
        return `WEB_ALLOWED_ORIGINS: keep ${context.crossOrigin}, the origin of this page, or it could not reach the server again`;
      }
    }
    if (touched('PORT') && next('PORT') !== context.listeningPort && !await this.checks.isPortFree(next('PORT'))) {
      return `PORT: another program uses port ${next('PORT')}. Choose another one`;
    }
    const workspace = next('WORKSPACE_DIR');
    if (Object.hasOwn(parsed, 'WORKSPACE_DIR') && workspace !== '') {
      const problem = await this.checks.projectsFolderProblem(workspace);
      if (problem) {
        return `WORKSPACE_DIR: ${problem}`;
      }
    }
    return undefined;
  }

  private isKey(key: string): key is SettingKey {
    return Object.hasOwn(SETTINGS_CATALOG, key);
  }
}
