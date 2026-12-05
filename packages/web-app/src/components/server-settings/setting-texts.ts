import type { SettingsSectionId } from '../settings-hub/settings-sections.js';


/** How a setting reads in the settings hub; `unit` adds a hint beside its number. */
export type SettingText = {
  readonly label: string;
  readonly description: string;
  readonly unit?: 'days' | 'characters' | 'MB' | 'files';
};

export const GROUP_TITLES: Readonly<Record<string, string>> = {
  general: 'General',
  network: 'Server',
  discord: 'Discord',
  web: 'Web interface',
  remote: 'Remote access',
  agents: 'Agent login',
  shell: 'Shell commands',
  turns: 'Turns and delegations',
  speech: 'Speech-to-text',
  system: 'Set at start',
};

/** The `general` group of the server holds the language and the session and log options, which sit in two sections. */
export function groupTitle(section: SettingsSectionId, group: string): string {
  return section === 'advanced' && group === 'general' ? 'Sessions and logs' : GROUP_TITLES[group] ?? group;
}

export const SETTING_TEXTS: Readonly<Record<string, SettingText>> = {
  USER_LANGUAGE: {
    label: 'Language',
    description: 'The language agents write to you in. Reset it and the CEO takes it from your next message.',
  },
  WORKSPACE_DIR: {
    label: 'Projects folder',
    description: 'The folder that holds your projects. Leave it empty for the workspaces folder of the server.',
  },
  PORT: { label: 'Port', description: 'The port the server listens on, for the web interface and the agent tools.' },
  HOST: {
    label: 'Listen on',
    description: '0.0.0.0 lets other devices of your network open the web interface; 127.0.0.1 keeps it to this machine.',
  },
  WEB_ENABLED: {
    label: 'Web interface',
    description: 'Serve the web interface. Turning it off leaves only Discord, so it needs the Discord bot set up.',
  },
  WEB_ACCESS_TOKEN: {
    label: 'Access token',
    description: 'The token a browser signs in with. Leave it empty to use the one generated on the first start. Remote access needs at least 32 characters.',
  },
  DISCORD_ENABLED: {
    label: 'Discord bot',
    description: 'Connects the bot while it has a token. Turn it off to keep the token without connecting.',
  },
  DISCORD_BOT_TOKEN: {
    label: 'Bot token',
    description: 'From the Bot tab of the Discord Developer Portal. It is never shown again once saved.',
  },
  DISCORD_GUILD_ID: {
    label: 'Server ID',
    description: 'Registers the slash commands in this server only. Leave it empty to register them globally.',
  },
  WEB_ALLOWED_ORIGINS: {
    label: 'Allowed origins',
    description: 'Other browser origins that may open the WebSocket, separated by commas. The page\'s own origin always may.',
  },
  WEB_UPLOAD_MAX_MB: {
    label: 'Largest attachment',
    description: 'The biggest file a message from the web may attach, up to 1024 MB.',
    unit: 'MB',
  },
  WEB_MAX_ATTACHMENTS: {
    label: 'Attachments per message',
    description: 'How many files a message from the web may attach, up to 100.',
    unit: 'files',
  },
  PUSH_ENABLED: {
    label: 'Push notifications',
    description: 'Send a notification to the devices that subscribed when an agent asks you a question or a turn ends. Turning it off sends nothing.',
  },
  REMOTE_ENABLED: {
    label: 'Remote access',
    description: 'Reach this server from anywhere through the signaling server below. Turning it off drops the remote browsers.',
  },
  REMOTE_URL: {
    label: 'Signaling server',
    description: 'HTTPS URL of a signaling server you trust: it serves the page that reads your access token.',
  },
  SESSION_IDLE_TIMEOUT_MS: {
    label: 'Idle session timeout',
    description: 'How long a quiet conversation keeps its agents running.',
  },
  QUESTION_TIMEOUT_MS: {
    label: 'Question timeout',
    description: 'How long a question waits for you before its recommended answer is taken. 0 waits for good.',
  },
  PREVIEW_IDLE_TIMEOUT_MS: {
    label: 'Preview idle timeout',
    description: 'How long a project preview keeps running once nobody has it open. 0 keeps it until you stop it.',
  },
  LOG_RETENTION_DAYS: { label: 'Log retention', description: 'How long the log files are kept.', unit: 'days' },
  AGENT_AUTH_ENABLED: {
    label: 'Agent login',
    description: 'Log the agent CLIs in from this interface and with /agent-auth on Discord.',
  },
  AGENT_AUTH_LOGIN_TIMEOUT_MS: {
    label: 'Login timeout',
    description: 'How long a login waits to be finished in the browser.',
  },
  AGENT_AUTH_STATUS_TIMEOUT_MS: {
    label: 'Login check timeout',
    description: 'How long a check of the login state may take.',
  },
  SHELL_COMMAND_ENABLED: {
    label: 'Shell commands',
    description: 'Run commands on the host with /shell on Discord. Anyone who reaches the bot can then run any command.',
  },
  SHELL_COMMAND_TIMEOUT_MS: { label: 'Command timeout', description: 'When a shell command is stopped.' },
  SHELL_COMMAND_MAX_OUTPUT_CHARS: {
    label: 'Output limit',
    description: 'How much of a command\'s output is kept, from its end.',
    unit: 'characters',
  },
  TURN_RETRY_BASE_DELAY_MS: {
    label: 'First retry after',
    description: 'The wait before a failed turn is tried again; each retry waits twice as long. 0 turns the retries off.',
  },
  TURN_RETRY_MAX_DELAY_MS: { label: 'Longest wait', description: 'The longest a single wait before a retry gets.' },
  TURN_RETRY_MAX_TOTAL_MS: {
    label: 'Retry for',
    description: 'How long after the first failure the retries go on.',
  },
  ARTIFACT_MAX_DELEGATIONS: {
    label: 'Delegations before freezing',
    description: 'A task that went through this many delegations freezes until you take it out. 0 turns it off.',
  },
  DELEGATION_SPEC_MAX_CHARS: {
    label: 'Specification limit',
    description: 'The longest specification the CEO may write for a task of the board. 0 turns it off.',
    unit: 'characters',
  },
  AGENT_RESULT_MAX_CHARS: {
    label: 'Result limit',
    description: 'The longest result that reaches the CEO whole once its task moved on. 0 turns the cut off.',
    unit: 'characters',
  },
  PARALLEL_DEVELOPERS: {
    label: 'Several developers at once',
    description: 'Lets the CEO run a developer on each of several tasks at the same time, every one in its own task folder. Each extra developer costs tokens and can conflict with the others when it merges, so it is off by default.',
  },
  STT_PROVIDER: {
    label: 'Provider',
    description: 'whisper-cpp transcribes audio on this computer; none hands the audio to the agent as a file.',
  },
  STT_MODEL: { label: 'Model', description: 'The whisper.cpp model, read as ggml-<name>.bin from the models folder of DATA_DIR.' },
  STT_DEVICE: {
    label: 'Speech device',
    description: 'auto uses the best device that works, gpu fails when no GPU works, and cpu never uses a GPU.',
  },
  STT_MODEL_PATH: { label: 'Model file', description: 'A model file of your own; it takes the place of the model name.' },
  STT_LANGUAGE: { label: 'Speech language', description: 'auto detects it, or a two-letter code such as en.' },
  STT_THREADS: { label: 'CPU threads', description: '0 uses every CPU.' },
  STT_TIMEOUT_MS: { label: 'Step timeout', description: 'The longest each transcription step may take.' },
  STT_WHISPER_BIN: { label: 'whisper-cli executable', description: 'Its name on the PATH, or its path.' },
  STT_FFMPEG_BIN: { label: 'ffmpeg executable', description: 'Its name on the PATH, or its path.' },
  AGENT_MCP_ENABLED: {
    label: 'Agent tools over MCP',
    description: 'Give the agents that take MCP servers the board and skill tools. Off, every agent writes its requests as tags.',
  },
  AGENT_CLI_CREDENTIAL_STORE: {
    label: 'Credential store',
    description: 'Where the agent CLIs that support it keep their login, such as file or keychain. Empty lets each CLI choose.',
  },
  CODEX_PATH: { label: 'Codex executable', description: 'The path of the Codex ACP adapter. Empty finds it on the PATH.' },
  CODEX_CONFIG: { label: 'Codex configuration', description: 'A JSON object of Codex options passed to every Codex session.' },
  CURSOR_API_ENDPOINT: { label: 'Cursor API endpoint', description: 'The Cursor API the Cursor agent calls. Empty uses Cursor\'s own.' },
  CURSOR_AUTH_TOKEN: { label: 'Cursor token', description: 'A Cursor token used in place of the login of the Cursor CLI.' },
  DATA_DIR: { label: 'Data folder', description: 'Where the database, logs, skills and keys of this server live.' },
  ARC_ENV_FILE: { label: 'Environment file', description: 'The .env file read at start; empty reads none.' },
  ARC_TOOLCHAIN_DIR: { label: 'Bundled tools', description: 'The Node.js and Git the desktop app ships, put first on the PATH.' },
  WEB_STATIC_DIR: { label: 'Web app folder', description: 'The built web app the server serves.' },
};

/** A setting this web app does not know yet reads as its key. */
export function settingText(key: string): SettingText {
  return SETTING_TEXTS[key] ?? { label: key, description: '' };
}
