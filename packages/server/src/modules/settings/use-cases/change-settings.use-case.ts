import { describeIssue } from '@agent-remote-control/protocol/schema-message';
import { failureOf, type Failure, messageOf, type Refused } from '@agent-remote-control/protocol/server-message';
import type { SettingKey, SettingValues } from '@agent-remote-control/protocol/settings';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { SETTINGS_CATALOG } from '../constants/settings-catalog.constant.js';
import { ISettingChecksPort } from '../ports/setting-checks.port.js';
import { ISettingsChangeNotifierPort } from '../ports/settings-change-notifier.port.js';
import { ISettingsStorePort } from '../ports/settings-store.port.js';
import { RuntimeSettingsService } from '../services/runtime-settings.service.js';


/** A value the schema of `key` refused: the key, then what the schema said. */
export function invalidValue(key: string, issue: string): Failure {
  const { text, code, params } = describeIssue(issue);
  return code
    ? failureOf('settings.invalid', { ...params, key, detail: text, detailCode: code })
    : failureOf('settings.invalid', { key, detail: text });
}

export type SettingsChange = {
  /** The values to save, by key, checked against the catalog. */
  readonly values?: Readonly<Record<string, unknown>>;
  /** The keys whose saved value is removed, so the environment variable or the default applies again. */
  readonly reset?: readonly string[];
};

export type SettingsChangeResult = { readonly ok: true } | Refused;

/** Who asks for the change. */
export type SettingsChangeContext = {
  /** The page's origin when it is another origin than the server's, which `WEB_ALLOWED_ORIGINS` lets in. */
  readonly crossOrigin?: string;
  /** The person reaches the server from another device of the network, not from this machine or over remote access. */
  readonly fromNetwork?: boolean;
  /** The port the server listens on now, which is not free because this server holds it. */
  readonly listeningPort?: number;
  /** The person reaches the server over remote access, which a change of it would cut off at once. */
  readonly viaRemote?: boolean;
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
      return { ok: false, ...failureOf('settings.unknown', { key: unknown }) };
    }
    const envOnly = [...Object.keys(values), ...reset].find(key => SETTINGS_CATALOG[key as SettingKey].envOnly);
    if (envOnly !== undefined) {
      return { ok: false, ...failureOf('settings.envOnly', { key: envOnly }) };
    }
    const appManaged = [...Object.keys(values), ...reset].find(key => this.runtime.resolve(key as SettingKey).source === 'app');
    if (appManaged !== undefined) {
      return { ok: false, ...failureOf('settings.appManaged', { key: appManaged }) };
    }
    const both = reset.find(key => key in values);
    if (both !== undefined) {
      return { ok: false, ...failureOf('settings.changeAndReset', { key: both }) };
    }
    const parsed: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      const result = SETTINGS_CATALOG[key as SettingKey].schema.safeParse(value);
      if (!result.success) {
        return { ok: false, ...invalidValue(key, result.error.issues[0].message) };
      }
      parsed[key] = result.data;
    }
    const refusal = await this.lockOut(parsed, reset as SettingKey[], context);
    if (refusal) {
      return { ok: false, ...refusal };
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
  private async lockOut(parsed: Readonly<Record<string, unknown>>, reset: readonly SettingKey[], context: SettingsChangeContext): Promise<Failure | undefined> {
    const next = <Key extends SettingKey>(key: Key): SettingValues[Key] => {
      if (Object.hasOwn(parsed, key)) {
        return parsed[key] as SettingValues[Key];
      }
      return reset.includes(key) ? this.runtime.fallback(key).value : this.runtime.get(key);
    };
    const touched = (key: SettingKey) => Object.hasOwn(parsed, key) || reset.includes(key);
    const wayIn: SettingKey[] = ['WEB_ENABLED', 'DISCORD_ENABLED', 'DISCORD_BOT_TOKEN'];
    if (wayIn.some(touched) && !next('WEB_ENABLED') && !(next('DISCORD_ENABLED') && next('DISCORD_BOT_TOKEN'))) {
      return failureOf('settings.noWayIn');
    }
    if (touched('HOST') && next('HOST') === '127.0.0.1' && context.fromNetwork) {
      return failureOf('settings.hostLoopback');
    }
    const remoteOff = (touched('WEB_ENABLED') && !next('WEB_ENABLED')) || (touched('REMOTE_ENABLED') && !next('REMOTE_ENABLED'));
    const remoteMoved = touched('REMOTE_URL') && next('REMOTE_URL') !== this.runtime.get('REMOTE_URL');
    if (context.viaRemote && (remoteOff || remoteMoved)) {
      return failureOf('settings.keepRemote');
    }
    if (touched('WEB_ALLOWED_ORIGINS') && context.crossOrigin) {
      const origins = next('WEB_ALLOWED_ORIGINS').split(',').map(origin => this.origin(origin));
      if (!origins.includes(this.origin(context.crossOrigin))) {
        return failureOf('settings.keepOrigin', { origin: context.crossOrigin });
      }
    }
    if (touched('PORT') && next('PORT') !== context.listeningPort && !await this.checks.isPortFree(next('PORT'))) {
      return failureOf('settings.portInUse', { port: next('PORT') });
    }
    const workspace = next('WORKSPACE_DIR');
    if (Object.hasOwn(parsed, 'WORKSPACE_DIR') && workspace !== '') {
      const problem = await this.checks.projectsFolderProblem(workspace);
      if (problem) {
        return failureOf('settings.workspaceFolder', { detail: messageOf(problem).text, detailCode: problem });
      }
    }
    return undefined;
  }

  /** The origin as `new URL` writes it, so case and a trailing slash do not matter; a scheme URL does not know is the scheme and host. */
  private origin(text: string): string {
    try {
      const { origin, protocol, host } = new URL(text.trim());
      return origin === 'null' ? `${protocol}//${host}` : origin;
    } catch {
      return text.trim();
    }
  }

  private isKey(key: string): key is SettingKey {
    return Object.hasOwn(SETTINGS_CATALOG, key);
  }
}
