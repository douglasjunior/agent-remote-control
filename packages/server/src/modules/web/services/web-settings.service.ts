import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { USER_LANGUAGE_KEY, userLanguageSchema, type SettingView } from '@agent-remote-control/protocol/settings';
import { Inject, Injectable } from '@nestjs/common';

import { TestDiscordConnectionUseCase, type TestDiscordConnectionInput } from '../../discord/use-cases/test-discord-connection.use-case.js';
import { IServerRestartPort } from '../../host-supervisor/ports/server-restart.port.js';
import { IAgentConfigurationPort } from '../../orchestrator/ports/agent-configuration.port.js';
import { ServerEnvironmentService } from '../../paths/services/server-environment.service.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { ChangeSettingsUseCase, invalidValue } from '../../settings/use-cases/change-settings.use-case.js';
import { GetSettingsUseCase } from '../../settings/use-cases/get-settings.use-case.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';


type SettingsEvent = Extract<ServerEvent, { type: 'settings' }>;
type DiscordTestEvent = Extract<ServerEvent, { type: 'settings.discord.test.result' }>;
type Outcome = { readonly ok: true } | Refused;

/** While no language is stored, the CEO takes it from the user's first message and agents write in English until then. */
const DEFAULT_LANGUAGE = 'English';

/**
 * The settings page: the runtime settings plus the user language, which lives with the preferences and has no
 * environment variable. A change is broadcast to every connection, so every open settings page shows it.
 */
@Injectable()
export class WebSettingsService {
  constructor(
    private readonly getSettings: GetSettingsUseCase,
    private readonly changeSettings: ChangeSettingsUseCase,
    private readonly testDiscordConnection: TestDiscordConnectionUseCase,
    @Inject(IAgentConfigurationPort) private readonly configuration: IAgentConfigurationPort,
    private readonly registry: WebConnectionRegistryService,
    private readonly runtime: RuntimeSettingsService,
    private readonly environment: ServerEnvironmentService,
    @Inject(IServerRestartPort) private readonly serverRestart: IServerRestartPort,
  ) {}

  async settings(): Promise<SettingsEvent> {
    return {
      type: 'settings',
      settings: [await this.languageView(), ...this.getSettings.execute()],
      restart: { pending: this.runtime.pendingRestart(), available: this.serverRestart.canRestart() },
    };
  }

  /** Checks the language and every other value before saving any of them. */
  async set(changes: Readonly<Record<string, unknown>>, connection?: IClientConnection): Promise<Outcome> {
    const { [USER_LANGUAGE_KEY]: language, ...values } = changes;
    if (language !== undefined) {
      const parsed = userLanguageSchema.safeParse(language);
      if (!parsed.success) {
        return { ok: false, ...invalidValue(USER_LANGUAGE_KEY, parsed.error.issues[0].message) };
      }
    }
    const result = await this.changeSettings.execute({ values }, this.context(connection));
    if (!result.ok) {
      return result;
    }
    if (language !== undefined) {
      await this.configuration.setLanguage(language as string);
    }
    await this.publish();
    return { ok: true };
  }

  async reset(keys: readonly string[], connection?: IClientConnection): Promise<Outcome> {
    const others = keys.filter(key => key !== USER_LANGUAGE_KEY);
    const result = await this.changeSettings.execute({ reset: others }, this.context(connection));
    if (!result.ok) {
      return result;
    }
    if (others.length < keys.length) {
      await this.configuration.resetLanguage();
    }
    await this.publish();
    return { ok: true };
  }

  /** Answers only a refusal: a restart drops every connection, and the page connects again on its own. */
  async restart(): Promise<Outcome> {
    return await this.serverRestart.restart()
      ? { ok: true }
      : { ok: false, ...failureOf('settings.cannotRestart') };
  }

  async testDiscord(input: TestDiscordConnectionInput): Promise<DiscordTestEvent> {
    return { type: 'settings.discord.test.result', ...await this.testDiscordConnection.execute(input) };
  }

  private context(connection: IClientConnection | undefined) {
    return {
      crossOrigin: connection?.crossOrigin,
      fromNetwork: connection?.fromNetwork,
      viaRemote: connection?.viaRemote,
      listeningPort: this.environment.port(),
    };
  }

  private async publish(): Promise<void> {
    this.registry.broadcast(await this.settings());
  }

  private async languageView(): Promise<SettingView> {
    const stored = await this.configuration.getStoredLanguage();
    return {
      key: USER_LANGUAGE_KEY,
      group: 'general',
      apply: 'live',
      envOnly: false,
      source: stored ? 'saved' : 'default',
      kind: 'text',
      value: stored ?? DEFAULT_LANGUAGE,
      defaultValue: DEFAULT_LANGUAGE,
    };
  }
}
