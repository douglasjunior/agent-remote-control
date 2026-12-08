# Configuration

Settings and environment variables of the server, and how each agent CLI connects.

## Environment variables

Copy the example file to `.env` at the project root and configure your credentials:

```bash
cp .env.example .env
```

The variables marked **Yes** in the last column are also changed from the **settings page** of the web interface (the gear icon in the header), without editing `.env`: a value saved there takes precedence over the variable, which takes precedence over the default, and "Remove saved value" brings the variable or the default back. Those marked **on restart** apply when the server starts again: the page lists them and, when the server runs in Docker or under the desktop app, offers "Restart now". The page refuses a change that would lock you out: the web interface and the Discord bot both off, listening on `127.0.0.1` from another device of the network, leaving the page's own origin out of `WEB_ALLOWED_ORIGINS`, turning remote access off or moving it to another server from a device that reaches ARC through it, a port another program uses, or a projects folder the server cannot write. Those marked **Read-only** locate the database, the env file or what the desktop app ships, so only their environment variable sets them: the page shows their value and where it comes from. Under the desktop app, the settings it manages (`WORKSPACE_DIR`, `PORT`, `WEB_ENABLED` and `WEB_ALLOWED_ORIGINS`, named in `ARC_APP_MANAGED_SETTINGS`) are read-only too and marked **App**: its window depends on them, and the projects folder changes from the app (the tray or the "Change…" button of Settings › General). A variable set to an empty value counts as set: `DISCORD_BOT_TOKEN=` in the environment keeps the bot off whatever `.env` says.

| Variable | Description | Where to Get It in Discord | Default | Web |
|---|---|---|---|---|
| `DISCORD_BOT_TOKEN` | Bot secret token | **Bot** tab > *Token* section > **Reset Token** button | *(Required for the Discord bot)* | Yes |
| `DISCORD_ENABLED` | Set to `false` to keep the bot off while keeping its token | — | `true` | Yes |
| `DISCORD_GUILD_ID` | Discord server ID | Right-click your server > **Copy Server ID** *(Developer Mode enabled)* | *(Optional)* | Yes |
| `WORKSPACE_DIR` | Root directory where repositories are cloned, one project per direct subfolder | Local machine configuration | `./workspaces` | Yes (on restart) |
| `DATA_DIR` | Directory for persisted data (`arc.sqlite`, the SQLite database with the web conversations, the prompt history, the agent, model and effort of each role of each conversation, the ACP session ids of its agents, its board and the work a restart interrupted, global preferences such as the user language and the settings saved from the web interface, and `skills/` with your own agent skills). JSON files of earlier versions that moved to the database are imported on the first boot and kept in `legacy-json-backup/` | Local machine configuration | `./data` | Read-only |
| `LOG_RETENTION_DAYS` | Days the log files in `DATA_DIR/logs` (`server-YYYY-MM-DD.jsonl`, one JSON record per line with `conversationId` when there is one) are kept | Local machine configuration | `14` | Yes |
| `PREVIEW_IDLE_TIMEOUT_MS` | Idle time (ms) until the dev server of a project preview is stopped, counted from the last time a web page asked about it. `0` keeps it running until the server stops | Local machine configuration | `1800000` (30 min) | Yes |
| `SESSION_IDLE_TIMEOUT_MS` | Idle time (ms) until a conversation's agent session is closed | Local machine configuration | `1800000` (30 min) | Yes |
| `QUESTION_TIMEOUT_MS` | Time (ms) the user has to answer an agent's question; afterwards the recommended answer is assumed and the agent is told the user was absent. `0` disables the timeout | Local machine configuration | `300000` (5 min) | Yes |
| `TURN_RETRY_BASE_DELAY_MS` | Wait (ms) before the first retry of a turn whose CEO failed; each retry after it waits twice as long. While it waits, the failure shows a countdown, with the choice to retry now or stop retrying (on Discord, any message retries now). `0` in this or the next two disables the retries | Local machine configuration | `15000` | Yes |
| `TURN_RETRY_MAX_DELAY_MS` | The longest a single wait before a retry gets (ms) | Local machine configuration | `7200000` (2 h) | Yes |
| `TURN_RETRY_MAX_TOTAL_MS` | How long after the first failure the retries last (ms); after it the failure stands and you take over | Local machine configuration | `18000000` (5 h) | Yes |
| `ARTIFACT_MAX_DELEGATIONS` | Delegations a task of the board goes through before the next one freezes it, the guard against agents looping on a task; only you take a task out of `frozen`. `0` disables it | Local machine configuration | `25` | Yes |
| `DELEGATION_SPEC_MAX_CHARS` | Longest specification (characters) the CEO may write for a delegation that names a task of the board, except to redirect the agent already working on it; the details belong in the task. `0` disables the limit | Local machine configuration | `600` | Yes |
| `AGENT_RESULT_MAX_CHARS` | Longest result (characters) whose verdict moved its task on that reaches the CEO whole; a longer one is cut. `0` disables the cut | Local machine configuration | `2000` | Yes |
| `PARALLEL_DEVELOPERS` | Lets the CEO run one developer on each of several tasks at the same time, every one in its own task folder; otherwise a conversation runs one developer. Each extra developer costs tokens and can conflict with the others when it merges | Local machine configuration | `false` | Yes |
| `AGENT_MCP_ENABLED` | Gives each agent whose CLI takes an HTTP MCP server the board and the skills as tools it calls during its turn, served at `/mcp` on `PORT` and open only to a credential the server hands that agent while it works. `false` leaves every agent on the requests it writes as tags in its answers, which also work with the tools on, for when an agent CLI misbehaves with MCP | Local machine configuration | `true` | Yes |
| `AGENT_CLI_CREDENTIAL_STORE` | Where the agent CLIs that support it keep their login (`file`, `keychain`, ...); empty lets each CLI choose | Local machine configuration | *(each CLI's own)* | Yes (on restart) |
| `CODEX_PATH` / `CODEX_CONFIG` | Path of the Codex CLI, and a JSON object of Codex options for every Codex session | Local machine configuration | *(on the `PATH`)* / *(none)* | Yes (on restart) |
| `CURSOR_API_ENDPOINT` / `CURSOR_AUTH_TOKEN` | Cursor API the Cursor agent calls, and a token used in place of the Cursor CLI's login | Local machine configuration | *(Cursor's own)* | Yes (on restart) |
| `AGENT_AUTH_ENABLED` | Enables logging the agent CLIs in from the web interface and `/agent-auth` on Discord. The login runs the CLI on the host and hands its login link to whoever asks, so keep it disabled when you do not trust everyone who can reach the bot or the web access token | Local machine configuration | `true` | Yes |
| `AGENT_AUTH_LOGIN_TIMEOUT_MS` | Time (ms) after which a login that was not finished in the browser is stopped | Local machine configuration | `900000` | Yes |
| `AGENT_AUTH_STATUS_TIMEOUT_MS` | Time (ms) a login-state check may take before the agent is shown as unknown | Local machine configuration | `30000` | Yes |
| `SHELL_COMMAND_ENABLED` | Enables running shell commands directly on the host, bypassing the agents (`/shell` on Discord). **Disabled by default**: when `true`, anyone who can reach the bot can execute arbitrary commands, so enable it only on a private server | Local machine configuration | `false` | Yes |
| `SHELL_COMMAND_TIMEOUT_MS` | Time (ms) after which a shell command is aborted | Local machine configuration | `60000` | Yes |
| `SHELL_COMMAND_MAX_OUTPUT_CHARS` | Maximum characters of output kept (the end is kept) | Local machine configuration | `8000` | Yes |
| `STT_PROVIDER` | Speech-to-text provider for audio attachments and voice messages: `whisper-cpp` (on this computer; the microphone offers to download `whisper-cli`, `ffmpeg` and the model into `DATA_DIR/speech` the first time, or they are taken from the settings below or the `PATH`) or `none` (the microphone of the web app does not record, and an audio file reaches the agent as a regular attachment, with a warning in the conversation) | Local machine configuration | `whisper-cpp` | Yes (on restart) |
| `STT_MODEL` | whisper.cpp model name; the file `ggml-<name>.bin` is read from `DATA_DIR/models`; Settings › Speech and the microphone download it (`base`, `small`, `medium` or `large-v3-turbo`), and the Docker image does on startup | [whisper.cpp models](https://huggingface.co/ggerganov/whisper.cpp) | `small` | Yes |
| `STT_DEVICE` | Where whisper.cpp runs: `auto` uses the best device that works (Metal and Core ML on a Mac, Vulkan on the GPU of any vendor on Windows and Linux, else the CPU), `gpu` fails when no GPU works, `cpu` never uses a GPU | Local machine configuration | `auto` | Yes |
| `STT_MODEL_PATH` | Explicit path to a whisper.cpp model file; overrides `STT_MODEL` | Local machine configuration | *(Optional)* | Yes |
| `STT_LANGUAGE` | ISO 639-1 language code of the speech, or `auto` to detect it | Local machine configuration | `auto` | Yes |
| `STT_THREADS` | CPU threads used by the transcription; `0` uses every CPU | Local machine configuration | `0` | Yes |
| `STT_TIMEOUT_MS` | Maximum time (ms) of each transcription step | Local machine configuration | `300000` (5 min) | Yes |
| `STT_WHISPER_BIN` / `STT_FFMPEG_BIN` | Executables used by the `whisper-cpp` provider; empty looks in `DATA_DIR/speech/bin`, then on the `PATH` (the Docker image sets them) | Local machine configuration | *(Optional)* | Yes |
| `PORT` | Port for the NestJS HTTP server | Local machine configuration | `3000` | Yes (on restart) |
| `HOST` | Address the server listens on: `0.0.0.0` (every interface; the banner and, on the server's machine, Settings › Network show the LAN links) or `127.0.0.1` (this machine only, with no LAN link) | Local machine configuration | `0.0.0.0` | Yes (on restart) |
| `ARC_ENV_FILE` | The env file the server reads: unset, the repository root's `.env`; empty, none; a path, that file | Local machine configuration | *(the root `.env`)* | Read-only |
| `ARC_APP_MANAGED_SETTINGS` | Settings the app that runs the server sets through their variables, comma-separated; the server takes those values whatever was saved and the page shows them read-only. The desktop app sets it | Local machine configuration | *(none)* | Read-only |
| `ARC_TOOLCHAIN_DIR` | Folder whose `bin/` the server puts first on its `PATH` and on the `PATH` of every process it starts; the desktop app sets it to its bundled Node.js | Local machine configuration | *(unset)* | Read-only |
| `WEB_ENABLED` / `WEB_ACCESS_TOKEN` / `WEB_ALLOWED_ORIGINS` | Web interface settings; see [Web interface](WEB.md) | Local machine configuration | `true` / *(generated)* / *(same origin only)* | `WEB_ENABLED` and `WEB_ACCESS_TOKEN`: Yes (on restart); `WEB_ALLOWED_ORIGINS`: Yes |
| `WEB_UPLOAD_MAX_MB` / `WEB_MAX_ATTACHMENTS` | Largest attachment (MB, up to `1024`) and attachments per message (up to `100`) of the web interface | Local machine configuration | `10` / `10` | Yes |
| `PUSH_ENABLED` | Notifications: push sent to the subscribed devices and, under the desktop app, its native notifications; see [Push notifications](WEB.md#push-notifications) | Local machine configuration | `true` | Yes |
| `REMOTE_ENABLED` / `REMOTE_URL` | Remote access settings; see [Remote access](WEB.md#remote-access) | Local machine configuration | `false` / *(required with remote access)* | Yes |


## Agent CLIs

| Agent | Command on `PATH` | How it connects | Setup |
|---|---|---|---|
| **Claude Code** | `claude` | Official ACP adapter [`@agentclientprotocol/claude-agent-acp`](https://www.npmjs.com/package/@agentclientprotocol/claude-agent-acp) (bundled) | Log in from the web interface or with `/agent-auth` |
| **OpenAI Codex** | `codex` | ACP adapter [`@agentclientprotocol/codex-acp`](https://www.npmjs.com/package/@agentclientprotocol/codex-acp) (bundled) | Log in from the web interface or with `/agent-auth` |
| **GitHub Copilot** | `copilot` | Native ACP mode (`copilot --acp`) | Log in from the web interface or with `/agent-auth` |
| **Cursor** | `cursor-agent` or `agent` | Native ACP mode (`cursor-agent acp`) | Log in from the web interface or with `/agent-auth` |
| **Google Antigravity** | `agy` | Native ACP mode (`agy acp`) | Log in from the web interface or with `/agent-auth` |
| **OpenCode** | `opencode` | Native ACP mode (`opencode acp`) | Works with its free and local models without a login |

You only need one of them. An agent is listed only when its command is on the `PATH` (the app installs none: each agent is installed with its vendor's instructions, linked from Settings › Agents). The bot lists the available agents on the first message and you can switch at any time with `/agent`; an agent installed while the bot runs shows up on the next listing.


### What the server expects of each CLI

- At least one agent installed and authenticated, with its command on the `PATH` (an agent without it is not offered):
  - **Claude Code CLI** (`claude` on the `PATH`, installed and authenticated by the user). The official ACP adapter `@agentclientprotocol/claude-agent-acp` ships with the dependencies and always runs the `claude` the server finds on the machine, never a binary bundled with an npm dependency. Claude Code sessions load the user's settings (`~/.claude/settings.json`, `CLAUDE.md`, hooks and skills) and run in `bypassPermissions` mode, which Claude Code refuses when the process runs as `root` without `IS_SANDBOX=1`;
  - **OpenAI Codex CLI** (`codex` on the `PATH`, authenticated with `codex login`). The ACP adapter `@agentclientprotocol/codex-acp` ships with the dependencies and runs the `codex` the server finds (`CODEX_PATH` first, then the `PATH`); sessions run in full-access mode, with no approval requests and no sandbox;
  - **GitHub Copilot CLI** (`copilot` on the `PATH`, authenticated with `copilot login`). Sessions run with tool autonomy (`allow_all`) enabled;
  - **Cursor CLI** (`cursor-agent` or `agent` on the `PATH`, authenticated with `cursor-agent login`). Sessions run without interactive approvals and without a sandbox;
  - **Google Antigravity CLI** (`agy` on the `PATH`);
  - **OpenCode CLI** (`opencode` on the `PATH`). It starts a background service of its own (`opencode serve --service`, port `49374`) that outlives the CLI, so run it with a stable `HOME`.
