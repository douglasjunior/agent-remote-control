import { i18n } from '../../i18n/i18n.js';
import type { SettingsSectionId } from '../settings-hub/settings-sections.js';


/** How a setting reads in the settings hub; `unit` adds a hint beside its number. */
export type SettingText = {
  readonly label: string;
  readonly description: string;
  readonly unit?: string;
};

const ns = { ns: 'settings' } as const;

function groupTitles(): Readonly<Record<string, string>> {
  return {
    general: i18n.t('groups.general', ns),
    network: i18n.t('groups.network', ns),
    discord: i18n.t('groups.discord', ns),
    web: i18n.t('groups.web', ns),
    remote: i18n.t('groups.remote', ns),
    agents: i18n.t('groups.agents', ns),
    shell: i18n.t('groups.shell', ns),
    turns: i18n.t('groups.turns', ns),
    speech: i18n.t('groups.speech', ns),
    system: i18n.t('groups.system', ns),
  };
}

/** The `general` group of the server holds the language and the session and log options, which sit in two sections. */
export function groupTitle(section: SettingsSectionId, group: string): string {
  return section === 'advanced' && group === 'general' ? i18n.t('groups.sessionsAndLogs', ns) : groupTitles()[group] ?? group;
}

/** The texts of every setting this app knows, written in the language the interface has now. */
function settingTexts(): Readonly<Record<string, SettingText>> {
  return {
    USER_LANGUAGE: { label: i18n.t('settingTexts.USER_LANGUAGE.label', ns), description: i18n.t('settingTexts.USER_LANGUAGE.description', ns) },
    WORKSPACE_DIR: { label: i18n.t('settingTexts.WORKSPACE_DIR.label', ns), description: i18n.t('settingTexts.WORKSPACE_DIR.description', ns) },
    PORT: { label: i18n.t('settingTexts.PORT.label', ns), description: i18n.t('settingTexts.PORT.description', ns) },
    HOST: { label: i18n.t('settingTexts.HOST.label', ns), description: i18n.t('settingTexts.HOST.description', ns) },
    WEB_ENABLED: { label: i18n.t('settingTexts.WEB_ENABLED.label', ns), description: i18n.t('settingTexts.WEB_ENABLED.description', ns) },
    WEB_ACCESS_TOKEN: { label: i18n.t('settingTexts.WEB_ACCESS_TOKEN.label', ns), description: i18n.t('settingTexts.WEB_ACCESS_TOKEN.description', ns) },
    DISCORD_ENABLED: { label: i18n.t('settingTexts.DISCORD_ENABLED.label', ns), description: i18n.t('settingTexts.DISCORD_ENABLED.description', ns) },
    DISCORD_BOT_TOKEN: { label: i18n.t('settingTexts.DISCORD_BOT_TOKEN.label', ns), description: i18n.t('settingTexts.DISCORD_BOT_TOKEN.description', ns) },
    DISCORD_GUILD_ID: { label: i18n.t('settingTexts.DISCORD_GUILD_ID.label', ns), description: i18n.t('settingTexts.DISCORD_GUILD_ID.description', ns) },
    WEB_ALLOWED_ORIGINS: { label: i18n.t('settingTexts.WEB_ALLOWED_ORIGINS.label', ns), description: i18n.t('settingTexts.WEB_ALLOWED_ORIGINS.description', ns) },
    WEB_UPLOAD_MAX_MB: { label: i18n.t('settingTexts.WEB_UPLOAD_MAX_MB.label', ns), description: i18n.t('settingTexts.WEB_UPLOAD_MAX_MB.description', ns), unit: i18n.t('settingUnits.MB', ns) },
    WEB_MAX_ATTACHMENTS: { label: i18n.t('settingTexts.WEB_MAX_ATTACHMENTS.label', ns), description: i18n.t('settingTexts.WEB_MAX_ATTACHMENTS.description', ns), unit: i18n.t('settingUnits.files', ns) },
    PUSH_ENABLED: { label: i18n.t('settingTexts.PUSH_ENABLED.label', ns), description: i18n.t('settingTexts.PUSH_ENABLED.description', ns) },
    REMOTE_ENABLED: { label: i18n.t('settingTexts.REMOTE_ENABLED.label', ns), description: i18n.t('settingTexts.REMOTE_ENABLED.description', ns) },
    REMOTE_URL: { label: i18n.t('settingTexts.REMOTE_URL.label', ns), description: i18n.t('settingTexts.REMOTE_URL.description', ns) },
    SESSION_IDLE_TIMEOUT_MS: { label: i18n.t('settingTexts.SESSION_IDLE_TIMEOUT_MS.label', ns), description: i18n.t('settingTexts.SESSION_IDLE_TIMEOUT_MS.description', ns) },
    QUESTION_TIMEOUT_MS: { label: i18n.t('settingTexts.QUESTION_TIMEOUT_MS.label', ns), description: i18n.t('settingTexts.QUESTION_TIMEOUT_MS.description', ns) },
    PREVIEW_IDLE_TIMEOUT_MS: { label: i18n.t('settingTexts.PREVIEW_IDLE_TIMEOUT_MS.label', ns), description: i18n.t('settingTexts.PREVIEW_IDLE_TIMEOUT_MS.description', ns) },
    LOG_RETENTION_DAYS: { label: i18n.t('settingTexts.LOG_RETENTION_DAYS.label', ns), description: i18n.t('settingTexts.LOG_RETENTION_DAYS.description', ns), unit: i18n.t('settingUnits.days', ns) },
    AGENT_AUTH_ENABLED: { label: i18n.t('settingTexts.AGENT_AUTH_ENABLED.label', ns), description: i18n.t('settingTexts.AGENT_AUTH_ENABLED.description', ns) },
    AGENT_AUTH_LOGIN_TIMEOUT_MS: { label: i18n.t('settingTexts.AGENT_AUTH_LOGIN_TIMEOUT_MS.label', ns), description: i18n.t('settingTexts.AGENT_AUTH_LOGIN_TIMEOUT_MS.description', ns) },
    AGENT_AUTH_STATUS_TIMEOUT_MS: { label: i18n.t('settingTexts.AGENT_AUTH_STATUS_TIMEOUT_MS.label', ns), description: i18n.t('settingTexts.AGENT_AUTH_STATUS_TIMEOUT_MS.description', ns) },
    SHELL_COMMAND_ENABLED: { label: i18n.t('settingTexts.SHELL_COMMAND_ENABLED.label', ns), description: i18n.t('settingTexts.SHELL_COMMAND_ENABLED.description', ns) },
    SHELL_COMMAND_TIMEOUT_MS: { label: i18n.t('settingTexts.SHELL_COMMAND_TIMEOUT_MS.label', ns), description: i18n.t('settingTexts.SHELL_COMMAND_TIMEOUT_MS.description', ns) },
    SHELL_COMMAND_MAX_OUTPUT_CHARS: { label: i18n.t('settingTexts.SHELL_COMMAND_MAX_OUTPUT_CHARS.label', ns), description: i18n.t('settingTexts.SHELL_COMMAND_MAX_OUTPUT_CHARS.description', ns), unit: i18n.t('settingUnits.characters', ns) },
    TURN_RETRY_BASE_DELAY_MS: { label: i18n.t('settingTexts.TURN_RETRY_BASE_DELAY_MS.label', ns), description: i18n.t('settingTexts.TURN_RETRY_BASE_DELAY_MS.description', ns) },
    TURN_RETRY_MAX_DELAY_MS: { label: i18n.t('settingTexts.TURN_RETRY_MAX_DELAY_MS.label', ns), description: i18n.t('settingTexts.TURN_RETRY_MAX_DELAY_MS.description', ns) },
    TURN_RETRY_MAX_TOTAL_MS: { label: i18n.t('settingTexts.TURN_RETRY_MAX_TOTAL_MS.label', ns), description: i18n.t('settingTexts.TURN_RETRY_MAX_TOTAL_MS.description', ns) },
    ARTIFACT_MAX_DELEGATIONS: { label: i18n.t('settingTexts.ARTIFACT_MAX_DELEGATIONS.label', ns), description: i18n.t('settingTexts.ARTIFACT_MAX_DELEGATIONS.description', ns) },
    DELEGATION_SPEC_MAX_CHARS: { label: i18n.t('settingTexts.DELEGATION_SPEC_MAX_CHARS.label', ns), description: i18n.t('settingTexts.DELEGATION_SPEC_MAX_CHARS.description', ns), unit: i18n.t('settingUnits.characters', ns) },
    AGENT_RESULT_MAX_CHARS: { label: i18n.t('settingTexts.AGENT_RESULT_MAX_CHARS.label', ns), description: i18n.t('settingTexts.AGENT_RESULT_MAX_CHARS.description', ns), unit: i18n.t('settingUnits.characters', ns) },
    PARALLEL_DEVELOPERS: { label: i18n.t('settingTexts.PARALLEL_DEVELOPERS.label', ns), description: i18n.t('settingTexts.PARALLEL_DEVELOPERS.description', ns) },
    STT_PROVIDER: { label: i18n.t('settingTexts.STT_PROVIDER.label', ns), description: i18n.t('settingTexts.STT_PROVIDER.description', ns) },
    STT_MODEL: { label: i18n.t('settingTexts.STT_MODEL.label', ns), description: i18n.t('settingTexts.STT_MODEL.description', ns) },
    STT_DEVICE: { label: i18n.t('settingTexts.STT_DEVICE.label', ns), description: i18n.t('settingTexts.STT_DEVICE.description', ns) },
    STT_MODEL_PATH: { label: i18n.t('settingTexts.STT_MODEL_PATH.label', ns), description: i18n.t('settingTexts.STT_MODEL_PATH.description', ns) },
    STT_LANGUAGE: { label: i18n.t('settingTexts.STT_LANGUAGE.label', ns), description: i18n.t('settingTexts.STT_LANGUAGE.description', ns) },
    STT_THREADS: { label: i18n.t('settingTexts.STT_THREADS.label', ns), description: i18n.t('settingTexts.STT_THREADS.description', ns) },
    STT_TIMEOUT_MS: { label: i18n.t('settingTexts.STT_TIMEOUT_MS.label', ns), description: i18n.t('settingTexts.STT_TIMEOUT_MS.description', ns) },
    STT_WHISPER_BIN: { label: i18n.t('settingTexts.STT_WHISPER_BIN.label', ns), description: i18n.t('settingTexts.STT_WHISPER_BIN.description', ns) },
    STT_FFMPEG_BIN: { label: i18n.t('settingTexts.STT_FFMPEG_BIN.label', ns), description: i18n.t('settingTexts.STT_FFMPEG_BIN.description', ns) },
    AGENT_MCP_ENABLED: { label: i18n.t('settingTexts.AGENT_MCP_ENABLED.label', ns), description: i18n.t('settingTexts.AGENT_MCP_ENABLED.description', ns) },
    AGENT_CLI_CREDENTIAL_STORE: { label: i18n.t('settingTexts.AGENT_CLI_CREDENTIAL_STORE.label', ns), description: i18n.t('settingTexts.AGENT_CLI_CREDENTIAL_STORE.description', ns) },
    CODEX_PATH: { label: i18n.t('settingTexts.CODEX_PATH.label', ns), description: i18n.t('settingTexts.CODEX_PATH.description', ns) },
    CODEX_CONFIG: { label: i18n.t('settingTexts.CODEX_CONFIG.label', ns), description: i18n.t('settingTexts.CODEX_CONFIG.description', ns) },
    CURSOR_API_ENDPOINT: { label: i18n.t('settingTexts.CURSOR_API_ENDPOINT.label', ns), description: i18n.t('settingTexts.CURSOR_API_ENDPOINT.description', ns) },
    CURSOR_AUTH_TOKEN: { label: i18n.t('settingTexts.CURSOR_AUTH_TOKEN.label', ns), description: i18n.t('settingTexts.CURSOR_AUTH_TOKEN.description', ns) },
    DATA_DIR: { label: i18n.t('settingTexts.DATA_DIR.label', ns), description: i18n.t('settingTexts.DATA_DIR.description', ns) },
    ARC_ENV_FILE: { label: i18n.t('settingTexts.ARC_ENV_FILE.label', ns), description: i18n.t('settingTexts.ARC_ENV_FILE.description', ns) },
    ARC_RESOURCES_DIR: { label: i18n.t('settingTexts.ARC_RESOURCES_DIR.label', ns), description: i18n.t('settingTexts.ARC_RESOURCES_DIR.description', ns) },
    WEB_STATIC_DIR: { label: i18n.t('settingTexts.WEB_STATIC_DIR.label', ns), description: i18n.t('settingTexts.WEB_STATIC_DIR.description', ns) },
    ARC_APP_MANAGED_SETTINGS: { label: i18n.t('settingTexts.ARC_APP_MANAGED_SETTINGS.label', ns), description: i18n.t('settingTexts.ARC_APP_MANAGED_SETTINGS.description', ns) },
  };
}

let cache: { readonly language: string; readonly texts: Readonly<Record<string, SettingText>> } | undefined;

/** A setting this web app does not know yet reads as its key. */
export function settingText(key: string): SettingText {
  if (cache?.language !== i18n.language) {
    cache = { language: i18n.language, texts: settingTexts() };
  }
  return cache.texts[key] ?? { label: key, description: '' };
}
