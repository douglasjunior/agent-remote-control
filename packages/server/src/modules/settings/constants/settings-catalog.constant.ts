import { SETTING_SCHEMAS, type SettingKey } from '@agent-remote-control/protocol/settings';

import type { SettingDefinition } from '../models/setting-definition.model.js';


type Details<Key extends SettingKey> = Omit<SettingDefinition<Key>, 'key' | 'env' | 'schema'>;

function define<Key extends SettingKey>(key: Key, details: Details<Key>): SettingDefinition<Key> {
  return { key, env: key, schema: SETTING_SCHEMAS[key] as unknown as SettingDefinition<Key>['schema'], ...details };
}

/**
 * Every environment variable the server reads, in the order the settings page shows them. Each one overrides the
 * variable named by `env`, except those marked `envOnly`: they are read before the database opens (`DATA_DIR` holds
 * it) or set by the desktop app for its own layout, so only the environment sets them and the page shows their value.
 * So do the settings `ARC_APP_MANAGED_SETTINGS` names, which the app that runs the server sets.
 */
export const SETTINGS_CATALOG: { readonly [Key in SettingKey]: SettingDefinition<Key> } = {
  WORKSPACE_DIR: define('WORKSPACE_DIR', { kind: 'text', group: 'general', apply: 'restart', defaultValue: '' }),
  PORT: define('PORT', { kind: 'integer', group: 'network', apply: 'restart', defaultValue: 3000 }),
  HOST: define('HOST', { kind: 'choice', group: 'network', apply: 'restart', defaultValue: '0.0.0.0', options: SETTING_SCHEMAS.HOST.options }),
  WEB_ENABLED: define('WEB_ENABLED', { kind: 'boolean', group: 'network', apply: 'restart', defaultValue: true }),
  WEB_ACCESS_TOKEN: define('WEB_ACCESS_TOKEN', { kind: 'secret', group: 'network', apply: 'restart', defaultValue: '' }),
  DISCORD_ENABLED: define('DISCORD_ENABLED', { kind: 'boolean', group: 'discord', apply: 'live', defaultValue: true }),
  DISCORD_BOT_TOKEN: define('DISCORD_BOT_TOKEN', { kind: 'secret', group: 'discord', apply: 'live', defaultValue: '' }),
  DISCORD_GUILD_ID: define('DISCORD_GUILD_ID', { kind: 'text', group: 'discord', apply: 'live', defaultValue: '' }),
  WEB_ALLOWED_ORIGINS: define('WEB_ALLOWED_ORIGINS', { kind: 'text', group: 'network', apply: 'live', defaultValue: '' }),
  WEB_UPLOAD_MAX_MB: define('WEB_UPLOAD_MAX_MB', { kind: 'integer', group: 'web', apply: 'live', defaultValue: 10 }),
  WEB_MAX_ATTACHMENTS: define('WEB_MAX_ATTACHMENTS', { kind: 'integer', group: 'web', apply: 'live', defaultValue: 10 }),
  PUSH_ENABLED: define('PUSH_ENABLED', { kind: 'boolean', group: 'web', apply: 'live', defaultValue: true }),
  REMOTE_ENABLED: define('REMOTE_ENABLED', { kind: 'boolean', group: 'remote', apply: 'live', defaultValue: false }),
  REMOTE_URL: define('REMOTE_URL', { kind: 'text', group: 'remote', apply: 'live', defaultValue: '' }),
  SESSION_IDLE_TIMEOUT_MS: define('SESSION_IDLE_TIMEOUT_MS', { kind: 'integer', group: 'general', apply: 'live', defaultValue: 1_800_000 }),
  QUESTION_TIMEOUT_MS: define('QUESTION_TIMEOUT_MS', { kind: 'integer', group: 'general', apply: 'live', defaultValue: 300_000 }),
  LOG_RETENTION_DAYS: define('LOG_RETENTION_DAYS', { kind: 'integer', group: 'general', apply: 'live', defaultValue: 14 }),
  PREVIEW_IDLE_TIMEOUT_MS: define('PREVIEW_IDLE_TIMEOUT_MS', { kind: 'integer', group: 'general', apply: 'live', defaultValue: 1_800_000 }),
  AGENT_AUTH_ENABLED: define('AGENT_AUTH_ENABLED', { kind: 'boolean', group: 'agents', apply: 'live', defaultValue: true }),
  AGENT_AUTH_LOGIN_TIMEOUT_MS: define('AGENT_AUTH_LOGIN_TIMEOUT_MS', { kind: 'integer', group: 'agents', apply: 'live', defaultValue: 900_000 }),
  AGENT_AUTH_STATUS_TIMEOUT_MS: define('AGENT_AUTH_STATUS_TIMEOUT_MS', { kind: 'integer', group: 'agents', apply: 'live', defaultValue: 30_000 }),
  SHELL_COMMAND_ENABLED: define('SHELL_COMMAND_ENABLED', { kind: 'boolean', group: 'shell', apply: 'live', defaultValue: false }),
  SHELL_COMMAND_TIMEOUT_MS: define('SHELL_COMMAND_TIMEOUT_MS', { kind: 'integer', group: 'shell', apply: 'live', defaultValue: 60_000 }),
  SHELL_COMMAND_MAX_OUTPUT_CHARS: define('SHELL_COMMAND_MAX_OUTPUT_CHARS', { kind: 'integer', group: 'shell', apply: 'live', defaultValue: 8_000 }),
  TURN_RETRY_BASE_DELAY_MS: define('TURN_RETRY_BASE_DELAY_MS', { kind: 'integer', group: 'turns', apply: 'live', defaultValue: 15_000 }),
  TURN_RETRY_MAX_DELAY_MS: define('TURN_RETRY_MAX_DELAY_MS', { kind: 'integer', group: 'turns', apply: 'live', defaultValue: 7_200_000 }),
  TURN_RETRY_MAX_TOTAL_MS: define('TURN_RETRY_MAX_TOTAL_MS', { kind: 'integer', group: 'turns', apply: 'live', defaultValue: 18_000_000 }),
  ARTIFACT_MAX_DELEGATIONS: define('ARTIFACT_MAX_DELEGATIONS', { kind: 'integer', group: 'turns', apply: 'live', defaultValue: 25 }),
  DELEGATION_SPEC_MAX_CHARS: define('DELEGATION_SPEC_MAX_CHARS', { kind: 'integer', group: 'turns', apply: 'live', defaultValue: 600 }),
  AGENT_RESULT_MAX_CHARS: define('AGENT_RESULT_MAX_CHARS', { kind: 'integer', group: 'turns', apply: 'live', defaultValue: 2_000 }),
  PARALLEL_DEVELOPERS: define('PARALLEL_DEVELOPERS', { kind: 'boolean', group: 'turns', apply: 'live', defaultValue: false }),
  /** The speech-to-text module picks its adapter once, when the server starts. */
  STT_PROVIDER: define('STT_PROVIDER', {
    kind: 'choice',
    group: 'speech',
    apply: 'restart',
    defaultValue: 'whisper-cpp',
    options: SETTING_SCHEMAS.STT_PROVIDER.options,
  }),
  STT_MODEL: define('STT_MODEL', { kind: 'text', group: 'speech', apply: 'live', defaultValue: 'small' }),
  STT_MODEL_PATH: define('STT_MODEL_PATH', { kind: 'text', group: 'speech', apply: 'live', defaultValue: '' }),
  STT_DEVICE: define('STT_DEVICE', {
    kind: 'choice',
    group: 'speech',
    apply: 'live',
    defaultValue: 'auto',
    options: SETTING_SCHEMAS.STT_DEVICE.options,
  }),
  STT_LANGUAGE: define('STT_LANGUAGE', { kind: 'text', group: 'speech', apply: 'live', defaultValue: 'auto' }),
  STT_THREADS: define('STT_THREADS', { kind: 'integer', group: 'speech', apply: 'live', defaultValue: 0 }),
  STT_TIMEOUT_MS: define('STT_TIMEOUT_MS', { kind: 'integer', group: 'speech', apply: 'live', defaultValue: 300_000 }),
  STT_WHISPER_BIN: define('STT_WHISPER_BIN', { kind: 'text', group: 'speech', apply: 'live', defaultValue: '' }),
  STT_FFMPEG_BIN: define('STT_FFMPEG_BIN', { kind: 'text', group: 'speech', apply: 'live', defaultValue: '' }),
  AGENT_MCP_ENABLED: define('AGENT_MCP_ENABLED', { kind: 'boolean', group: 'agents', apply: 'live', defaultValue: true }),
  /** The agent CLIs read these from the environment the server passes them, which is fixed when the server starts. */
  AGENT_CLI_CREDENTIAL_STORE: define('AGENT_CLI_CREDENTIAL_STORE', { kind: 'text', group: 'agents', apply: 'restart', defaultValue: '' }),
  CODEX_PATH: define('CODEX_PATH', { kind: 'text', group: 'agents', apply: 'restart', defaultValue: '' }),
  CODEX_CONFIG: define('CODEX_CONFIG', { kind: 'text', group: 'agents', apply: 'restart', defaultValue: '' }),
  CURSOR_API_ENDPOINT: define('CURSOR_API_ENDPOINT', { kind: 'text', group: 'agents', apply: 'restart', defaultValue: '' }),
  CURSOR_AUTH_TOKEN: define('CURSOR_AUTH_TOKEN', { kind: 'secret', group: 'agents', apply: 'restart', defaultValue: '' }),
  DATA_DIR: define('DATA_DIR', { envOnly: true, kind: 'text', group: 'system', apply: 'restart', defaultValue: '' }),
  ARC_ENV_FILE: define('ARC_ENV_FILE', { envOnly: true, kind: 'text', group: 'system', apply: 'restart', defaultValue: '' }),
  ARC_RESOURCES_DIR: define('ARC_RESOURCES_DIR', { envOnly: true, kind: 'text', group: 'system', apply: 'restart', defaultValue: '' }),
  WEB_STATIC_DIR: define('WEB_STATIC_DIR', { envOnly: true, kind: 'text', group: 'system', apply: 'restart', defaultValue: '' }),
  /** The settings the app that runs the server sets through their variables, comma-separated (`RuntimeSettingsService`). */
  ARC_APP_MANAGED_SETTINGS: define('ARC_APP_MANAGED_SETTINGS', { envOnly: true, kind: 'text', group: 'system', apply: 'restart', defaultValue: '' }),
};

export const SETTING_KEYS = Object.keys(SETTINGS_CATALOG) as SettingKey[];
