# ACP Adapters

Every adapter extends `AbstractAcpAdapter`, spawns its CLI in `tmpdir()` with `agentSpawnOptions` (the session directory is
the `cwd` of `createSession(cwd)` and `loadSession(cwd, id)`), and applies its `sessionConfigPresets()` to every
created or loaded session. Nobody answers a `session/request_permission` in a remote session: the adapters turn
interactive approval off where the CLI allows it, and the `AbstractAcpAdapter` handler approves any permission request
that still arrives, preferring `allow_always` over `allow_once`.

## `AntigravityAdapter` (`agentName = 'agy'`)

Integrates the Antigravity CLI through its native ACP server:

- Runs `agy acp --process-per-session --dangerously-skip-permissions` from the `PATH` through `IProcessRunnerPort.spawn`. Without `--process-per-session` the server keeps the `cwd` of the first session, which is the discovery session in `tmpdir()`, so every later session would work there.
- The agent advertises `loadSession` and `sessionCapabilities` (`resume`, `close`, `load`, `list`), and publishes the options `model`, `thought_level` and `mode`. A turn ends with `usage` in the `session/prompt` response; a cancel answers `stopReason: cancelled` and the next prompt works on the same session.
- `getQuota()` runs `agy --output-format json --print /usage` via `IProcessRunnerPort.run` and converts the output in a private method of the adapter.
- Without a login, `session/new` fails with JSON-RPC `-32000` `Authentication required`, which `AbstractAcpAdapter.buildTransportError` raises as `AgentAuthRequiredError`.

## `ClaudeCodeAdapter` (`agentName = 'claude'`)

Integrates the Claude Code CLI through the official ACP adapter `@agentclientprotocol/claude-agent-acp` (a project
dependency), with no bridge of its own:

- Runs `node <claude-agent-acp>/dist/index.js`, resolved with `createRequire(import.meta.url)`.
- Sets `SLASH_COMMAND_TOOL_CHAR_BUDGET=100000`, over any value of the environment. It is the budget, in characters, of the skill listing Claude Code keeps in context; the default (1% of the window) truncates descriptions when the project has a few dozen skills.
- Sets `CLAUDE_CODE_ARTIFACT=1`, which enables Claude Code artifacts in the session.
- Sets `CLAUDE_CODE_EXECUTABLE` to the path `IAgentCliResolverPort` resolves for `claude`, replacing one inherited from the server's environment, so the Claude Agent SDK runs the CLI installed and authenticated by the user. The SDK runs the path directly, so the resolver turns an npm `.cmd` shim on Windows into the `.exe` or `.js` it points to. Without a CLI the agent does not start (`AgentCliMissingError`): the SDK would run the binary of its own dependencies, which the desktop app does not ship.
- Session preset `mode = bypassPermissions`. Claude Code does not offer this mode to a `root` process without `IS_SANDBOX=1`; in that case the session stays in the user's default mode and permission requests are approved by the `AbstractAcpAdapter` handler.
- The agent advertises `loadSession` and `_meta.steering.supported`, so resumption, steering (`_session/steering`) and the cancellation ladder with steering work without specific code. `session/load` replays the history before responding and restores neither model, effort nor mode; the base adapter's `applySessionConfig` reapplies them.
- The published options are `model` (aliases such as `opus`, `sonnet`, `haiku` and full IDs), `effort` (`thought_level` category, absent for models without effort, such as `haiku`), `mode` and `fast`. Efforts depend on the model and are read through the `getAvailableEffortsForModel` probe session.
- The session loads the user's Claude Code settings (`~/.claude/settings.json`, `CLAUDE.md`, hooks, skills), since the SDK runs with user, project and local `settingSources`.
- `getQuota()` writes the `get_usage` control request of the Claude Agent SDK to `claude -p --input-format stream-json --output-format stream-json --verbose` via `IProcessRunnerPort.run` and converts the plan limits of the answer (`five_hour`, `seven_day`, `seven_day_opus`, `seven_day_sonnet`, `model_scoped`), mapping the session limit to `5h` and the weekly ones to `7d`. `skip_behaviors` leaves out the scan of the local transcripts. The SDK marks the request as experimental, so when no limit can be read from the answer the adapter reads the text of `claude -p /usage`: the `<label>: <N>% used` lines, with the `resets <time> (<zone>)` segment wherever it is among the ones separated by `·`. `usage_response_unreadable` and `usage_text_unreadable` in the debug log mean that the source answered in a shape the adapter does not know; an answer without limits, as with an API key, goes to the text without the first one.

## `CopilotAdapter` (`agentName = 'copilot'`)

Integrates the GitHub Copilot CLI through the CLI's own native ACP mode, with no bridge or extra dependency:

- Runs `copilot --acp --stdio` from the `PATH`. Authentication is the user's (`copilot login`).
- Passes `SKILL_CHAR_BUDGET=100000` as a default, which a value in the server's environment overrides: at the default of 15 thousand characters, skills that do not fit are listed by name only.
- Session preset `permissions = on`: the `allow_all` option turns on tool autonomy, and the agent runs tools without `session/request_permission`.
- The agent advertises `loadSession`, but not `_meta.steering`: `sendSteeringPrompt` resolves `unsupported` without sending anything, and the cancellation ladder resends `session/cancel`.
- The published options are `mode` (`agent`, `plan`, `autopilot`, with URL IDs), `model` (models from several providers, including `auto`), `reasoning_effort` (`thought_level` category) and `allow_all` (`permissions` category).
- `getQuota()` runs `gh api /copilot_internal/user` (an undocumented internal endpoint, uses `gh` authentication) and converts it in a private method of the adapter: it ignores unlimited snapshots and maps the rest to `monthly` buckets.

## `CodexAdapter` (`agentName = 'codex'`)

Integrates OpenAI Codex through the `@agentclientprotocol/codex-acp` bridge (a project dependency):

- Runs `node <codex-acp>/dist/index.js`, resolved with `createRequire(import.meta.url)`. The bridge ignores command-line arguments and reads its options from the environment.
- Sets the bridge's `CODEX_PATH` to the path the resolver returns, the `codex` on the `PATH`; without one the agent does not start (`AgentCliMissingError`), since the bridge would run the `@openai/codex` binary of its dependencies, which the desktop app does not ship. Authentication is the user's (`codex login`).
- `CODEX_CONFIG` is `{ "skills.max_context_tokens": 10000 }`, the ceiling Codex accepts for the skill listing (default of 2% of the window); everything else comes from the user's Codex configuration.
- Session preset `mode = agent-full-access`: the bridge applies approval and sandbox from the mode on each turn, so they do not come from the config. The `agent-full-access` mode never asks for approval and uses no sandbox.
- The bridge advertises `_meta.steering.supported` in `initialize`, so steering (`_session/steering`) works without specific code. Its documentation does not mention it: recheck the capability on every upgrade.
- `getQuota()` spawns `codex app-server` (the resolved path), performs the JSON-RPC `initialize`, `initialized` and `account/rateLimits/read` exchange within 10 s, kills the server and converts the `primary`/`secondary` windows in a private method of the adapter.
- **Known Codex behavior to recheck on every upgrade**: `session/load` resumes a thread on the model of the Codex config, not the one it recorded ([openai/codex#32061](https://github.com/openai/codex/issues/32061)), and Codex warns `This session was recorded with model X but is resuming with Y`. The warning arrives as a notice in the log. `applySessionConfig` restores the configured model before the first prompt, so no turn runs on the other model. With `codex-acp` 2.5.0, a CEO rollout had no model-switch instruction after its resumes and its prompt cache stayed intact. The Codex App Server documentation describes a one-time model-switch instruction for a resume on a different model, so compare `turn_context` and `token_count` in `~/.codex/sessions` after resuming: extra tokens there would justify starting Codex on the configured model through `CODEX_CONFIG`.

## `CursorAdapter` (`agentName = 'cursor'`)

Integrates the Cursor CLI through its native ACP mode:

- Runs the resolved CLI (`cursor-agent`, or `agent`, the name in newer installations, when only it is on the `PATH`) with `--force --sandbox disabled --trust --approve-mcps acp`. The global flags come before the subcommand and turn off all interactive approval.
- Answers the blocking methods `cursor/ask_question` (`skipped`) and `cursor/create_plan` (`rejected`) with a message telling the agent to write the question (with the `<question>` tags of the question protocol) or the plan in the final response, so the turn is not left waiting.
- Cursor encodes the model parameters in the ID itself (`claude-opus-5[thinking=true,effort=high,fast=false]`) and publishes no effort option; `mapModel` carries the reasoning level and `fast` into the display name and lists the parameters in the description.
- `getQuota()` posts to the Cursor API `DashboardService/GetCurrentPeriodUsage` (Connect JSON, `https://api2.cursor.sh`, 10 s timeout) with the access token the Cursor CLI stored at login where it keeps it by default: the macOS Keychain (`/usr/bin/security find-generic-password -a cursor-user -s cursor-access-token -w`), else `auth.json` (`XDG_CONFIG_HOME/cursor` on Linux, `APPDATA/Cursor` on Windows). An expired JWT is never sent and the token never reaches a log. The plan usage becomes the `Included usage`, `Auto` and `API` buckets of the billing cycle (`daily`, `weekly`, `monthly` or `cycle`, from the cycle's length).

## `OpenCodeAdapter` (`agentName = 'opencode'`)

Integrates the OpenCode CLI through its native ACP mode:

- Runs `opencode acp` from the `PATH`. It publishes the options `model` and `mode`.
- It has no quota: OpenCode bills through the configured model provider.
- It works without a login, with the free `opencode/*` models and with local models, so `IAgentAuthPort` does not cover it.
- The CLI starts a background service of its own (`opencode serve --service`, port `49374`) that outlives the ACP process. The adapter never stops it, and every `opencode` run must use the same `HOME`, because a service started under another `HOME` makes the next run fail with `Managed service port 49374 ... already in use`.

## MCP servers

`createSession` and `loadSession` attach `AgentMcpServer` entries as ACP `mcpServers` of type `http`; an agent that does
not advertise `agentCapabilities.mcpCapabilities.http` fails them with `AgentHttpMcpUnsupportedError`. The port has no stdio variant: Copilot drops a stdio
server sent over ACP, logging only `Rejecting non-http/sse MCP server "<name>" from client` in `~/.copilot/logs`, so
the session would start without its tools. What each CLI does with an HTTP server, measured on real sessions:

| Agent | Advertises | Tool name the model sees |
|---|---|---|
| Antigravity (`agy`) | `http` | `mcp_<server>_<tool>` |
| Claude Code | `http`, `sse` | `mcp__<server>__<tool>`, loaded through `ToolSearch` |
| Copilot | `http`, `sse` | `<server>-<tool>` |
| Codex | `http` | `mcp.<server>.<tool>` |
| Cursor | `http`, `sse` | `<server>: <tool>` |
| OpenCode | `http` | none: its `execute` code tool runs `tools["<server>"].<tool>(...)` |

- Every CLI starts the servers sent with `session/load` and lists their tools again in the new process, so a server
  is attached on every creation and every load.
- No CLI raises `session/request_permission` for an MCP tool under the adapters' approval flags and presets.
- Cursor cancels an MCP call after 60 s (`MCP error -32001: Request timed out`, then `notifications/cancelled`) and
  hands that to the model as the tool's output, so a tool must answer quickly and never wait for a person.
- Antigravity, Claude Code and Copilot send the MCP `server/discover` request first and carry on when it answers
  `Method not found`.
- Antigravity adds a `toolSummary` argument to the calls it reports, so a server ignores arguments it does not know.
- Clients may open a `GET` stream on the endpoint and may end with `DELETE`; Copilot does not always send the
  `DELETE`.
- The `instructions` of the MCP `initialize` result reach the model on Claude Code, which keeps them across a
  compaction; Codex shows only their first line. A tool description does not reach the model on five of the six
  CLIs.
