import { z } from 'zod';

import { MAX_ATTACHMENTS, MAX_UPLOAD_MB } from './limits.js';
import { trustedSignalingBaseUrl } from './remote-link.js';
import { schemaMessage } from './schema-message.js';


const positiveInteger = z.number().int(schemaMessage('settings.schema.wholeNumber')).min(1, schemaMessage('settings.schema.aboveZero')).max(Number.MAX_SAFE_INTEGER);
/** `0` turns off the limit or the feature the setting bounds. */
const nonNegativeInteger = z.number().int(schemaMessage('settings.schema.wholeNumber')).min(0, schemaMessage('settings.schema.zeroOrMore')).max(Number.MAX_SAFE_INTEGER);
/** Node's timers fire at once for a delay above 2^31 - 1 ms, so a duration a timer waits stays below it. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;
const positiveDuration = positiveInteger.max(MAX_TIMER_DELAY_MS, schemaMessage('settings.schema.atMostDays'));
const nonNegativeDuration = nonNegativeInteger.max(MAX_TIMER_DELAY_MS, schemaMessage('settings.schema.atMostDays'));
/** Empty leaves the variable unset, so the server or the CLI uses its own default. */
const optionalText = z.string().trim().max(4096, schemaMessage('settings.schema.shorterValue'));
const absoluteFolder = z.string().trim().refine(
  text => text === '' || /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(text),
  schemaMessage('settings.schema.fullFolderPath'),
);

/** `new URL(...).origin` is `null` for a scheme such as the desktop app's `app://arc`, which is the scheme and the host. */
const CUSTOM_SCHEME_ORIGIN = /^[a-z][a-z0-9+.-]*:\/\/[a-z0-9.-]+$/;

const origins = z.string().trim().refine(
  text => text.split(',').map(origin => origin.trim()).filter(Boolean).every((origin) => {
    const bare = origin.replace(/\/+$/, '');
    try {
      return new URL(origin).origin === bare || CUSTOM_SCHEME_ORIGIN.test(bare);
    } catch {
      return false;
    }
  }),
  schemaMessage('settings.schema.origins'),
);

/**
 * The value each setting takes, by the name of the environment variable it overrides. The server checks every change
 * with these schemas, and the web app checks the form with them.
 */
export const SETTING_SCHEMAS = {
  WORKSPACE_DIR: absoluteFolder,
  PORT: z.number().int(schemaMessage('settings.schema.wholeNumber')).min(1, schemaMessage('settings.schema.port')).max(65_535, schemaMessage('settings.schema.port')),
  HOST: z.enum(['0.0.0.0', '127.0.0.1']),
  WEB_ENABLED: z.boolean(),
  WEB_ACCESS_TOKEN: z.string().trim().refine(
    text => text.length <= 512 && !/\s/.test(text),
    schemaMessage('settings.schema.accessToken'),
  ),
  DISCORD_ENABLED: z.boolean(),
  DISCORD_BOT_TOKEN: z.string().trim().max(200, schemaMessage('settings.schema.botToken')),
  DISCORD_GUILD_ID: z.string().trim().regex(/^(\d{17,20})?$/, schemaMessage('settings.schema.guildId')),
  WEB_ALLOWED_ORIGINS: origins,
  WEB_UPLOAD_MAX_MB: positiveInteger.max(MAX_UPLOAD_MB, schemaMessage('settings.schema.atMost', { max: MAX_UPLOAD_MB })),
  WEB_MAX_ATTACHMENTS: positiveInteger.max(MAX_ATTACHMENTS, schemaMessage('settings.schema.atMost', { max: MAX_ATTACHMENTS })),
  PUSH_ENABLED: z.boolean(),
  REMOTE_ENABLED: z.boolean(),
  REMOTE_URL: z.string().trim().refine(
    text => text === '' || trustedSignalingBaseUrl(text) !== null,
    schemaMessage('settings.schema.signalingUrl'),
  ),
  SESSION_IDLE_TIMEOUT_MS: positiveDuration,
  QUESTION_TIMEOUT_MS: nonNegativeDuration,
  LOG_RETENTION_DAYS: positiveInteger,
  /** `0` keeps a preview running until someone stops it. */
  PREVIEW_IDLE_TIMEOUT_MS: nonNegativeDuration,
  AGENT_AUTH_ENABLED: z.boolean(),
  AGENT_AUTH_LOGIN_TIMEOUT_MS: positiveDuration,
  AGENT_AUTH_STATUS_TIMEOUT_MS: positiveDuration,
  SHELL_COMMAND_ENABLED: z.boolean(),
  SHELL_COMMAND_TIMEOUT_MS: positiveDuration,
  SHELL_COMMAND_MAX_OUTPUT_CHARS: positiveInteger,
  TURN_RETRY_BASE_DELAY_MS: nonNegativeDuration,
  TURN_RETRY_MAX_DELAY_MS: nonNegativeDuration,
  TURN_RETRY_MAX_TOTAL_MS: nonNegativeDuration,
  ARTIFACT_MAX_DELEGATIONS: nonNegativeInteger,
  DELEGATION_SPEC_MAX_CHARS: nonNegativeInteger,
  AGENT_RESULT_MAX_CHARS: nonNegativeInteger,
  PARALLEL_DEVELOPERS: z.boolean(),
  STT_PROVIDER: z.enum(['whisper-cpp', 'none']),
  STT_MODEL: z.string().trim().regex(/^[\w.-]+$/, schemaMessage('settings.schema.modelName')),
  STT_MODEL_PATH: z.string().trim(),
  /** `auto` uses the best device that works, `gpu` fails visibly when none does and `cpu` never uses a GPU. */
  STT_DEVICE: z.enum(['auto', 'gpu', 'cpu']),
  STT_LANGUAGE: z.string().trim().regex(/^(auto|[a-z]{2})$/, schemaMessage('settings.schema.speechLanguage')),
  /** `0` uses every CPU. */
  STT_THREADS: nonNegativeInteger,
  STT_TIMEOUT_MS: positiveDuration,
  /** Empty looks in `DATA_DIR/speech/bin`, then on the `PATH`. */
  STT_WHISPER_BIN: optionalText,
  STT_FFMPEG_BIN: optionalText,
  AGENT_MCP_ENABLED: z.boolean(),
  AGENT_CLI_CREDENTIAL_STORE: z.string().trim().regex(/^[\w-]*$/, schemaMessage('settings.schema.credentialStore')),
  CODEX_PATH: optionalText,
  CODEX_CONFIG: optionalText.refine((text) => {
    if (text === '') {
      return true;
    }
    try {
      const value: unknown = JSON.parse(text);
      return typeof value === 'object' && value !== null && !Array.isArray(value);
    } catch {
      return false;
    }
  }, schemaMessage('settings.schema.jsonObject')),
  CURSOR_API_ENDPOINT: optionalText.refine(text => text === '' || /^https?:\/\/\S+$/.test(text), schemaMessage('settings.schema.httpUrl')),
  CURSOR_AUTH_TOKEN: optionalText,
  DATA_DIR: z.string(),
  ARC_ENV_FILE: z.string(),
  ARC_TOOLCHAIN_DIR: z.string(),
  WEB_STATIC_DIR: z.string(),
  ARC_APP_MANAGED_SETTINGS: z.string(),
};

export type SettingKey = keyof typeof SETTING_SCHEMAS;
export type SettingValues = { [Key in SettingKey]: z.infer<(typeof SETTING_SCHEMAS)[Key]> };

/** The language agents write to the user in, kept with the preferences rather than the settings, so it has no variable. */
export const USER_LANGUAGE_KEY = 'USER_LANGUAGE';
export const userLanguageSchema = z.string()
  .transform(text => text.replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1, schemaMessage('settings.schema.languageName')).max(64, schemaMessage('settings.schema.languageShorter')).regex(/^[^<>[\]`]*$/, schemaMessage('settings.schema.languageCharacters')));

/** `live` applies at once; `restart` applies when the server starts again. */
export const settingApplySchema = z.enum(['live', 'restart']);
export type SettingApply = z.infer<typeof settingApplySchema>;

/**
 * Where the value in use comes from: saved from the web, an environment variable, the default, or the app that runs the
 * server, which names it in `ARC_APP_MANAGED_SETTINGS` and sets it through its environment variable, out of the page's reach.
 */
export const settingSourceSchema = z.enum(['saved', 'env', 'default', 'app']);
export type SettingSource = z.infer<typeof settingSourceSchema>;

/** A key or a group this web app does not know still parses, so a newer server does not break the page. */
const settingBase = {
  key: z.string(),
  group: z.string(),
  apply: settingApplySchema,
  source: settingSourceSchema,
  /** The environment variable of the setting; absent when it has none, like the user language. */
  env: z.string().optional(),
  /** `true` when only the environment variable sets it: the page shows the value and takes no change. */
  envOnly: z.boolean(),
};

/** A setting as the server shows it; a secret says only whether it holds a value, never the value. */
export const settingViewSchema = z.discriminatedUnion('kind', [
  z.object({ ...settingBase, kind: z.literal('boolean'), value: z.boolean(), defaultValue: z.boolean() }),
  z.object({ ...settingBase, kind: z.literal('integer'), value: z.number(), defaultValue: z.number() }),
  z.object({ ...settingBase, kind: z.literal('text'), value: z.string(), defaultValue: z.string() }),
  z.object({
    ...settingBase,
    kind: z.literal('choice'),
    value: z.string(),
    defaultValue: z.string(),
    options: z.array(z.string()),
  }),
  z.object({ ...settingBase, kind: z.literal('secret'), value: z.object({ set: z.boolean() }) }),
]);
export type SettingView = z.infer<typeof settingViewSchema>;

/** The settings saved since the server started that apply on restart, and whether this server can restart itself. */
export const settingsRestartSchema = z.object({
  /** The keys whose saved value waits for a restart. */
  pending: z.array(z.string()),
  /** An app supervises the server, or a container's restart policy starts it again, so `server.restart` works. */
  available: z.boolean(),
});
export type SettingsRestart = z.infer<typeof settingsRestartSchema>;
