---
name: agent-port
description: >
  Integrates AI coding agent CLIs over the Agent Client Protocol (ACP) behind the IAgentPort
  port: session lifecycle and resumption, cancellation, streaming activities, the agent factory
  and the per-CLI adapters (Antigravity, Claude Code, Copilot, Codex, Cursor, OpenCode), plus
  the CLI login and login-state probes that authenticate them, and the detection and resolution of the CLIs the
  user installed (IAgentCliResolverPort, ListAgentAvailabilityUseCase, AgentCliMissingError, Windows shims). Use when
  implementing, extending or consuming agents, ACP subprocesses, session/load, cancellation, quotas, agent login or
  the detection of installed agent CLIs.
---

# Agent Port and ACP Integration

> **Maintaining this skill**
>
> Update this document whenever any rule described here changes. The criterion is not
> which rule — it is the nature of the change: the communication protocol, session
> lifecycle or agent contract changed → update; internal cosmetic adjustment that
> preserves the consolidated rules → leave it alone.

## Reference files

- [references/acp-adapters.md](references/acp-adapters.md): each per-CLI adapter — command line, environment
  variables, session presets, published options, steering and resumption support, quota source, MCP server support
  and known CLI behavior. Read it when changing, debugging or adding an adapter, when touching `getQuota()` of one
  agent, or before attaching an MCP server to a session.
- [references/cli-login.md](references/cli-login.md): `IAgentAuthPort` in full — status probes and login commands per
  agent, the Copilot pseudo-terminal, output parsing, code input, cancellation and timeouts. Read it when changing
  agent login or the login-state probes.

## `IAgentPort` Contract

The `IAgentPort` port lives in `packages/server/src/modules/agent/ports/agent.port.ts` and decouples
the application core from the technical details of communicating with AI agents.

Each `IAgentPort` instance represents one agent subprocess with a single ACP
session. Consumers obtain instances through the `IAgentPortFactory` factory
(`packages/server/src/modules/agent/ports/agent-port-factory.port.ts`), registered in `AgentModule` with
`AcpAgentPortFactoryAdapter`:

```ts
@Inject(IAgentPortFactory) private readonly agentPortFactory: IAgentPortFactory

const agentPort = this.agentPortFactory.create('claude');
```

The factory exposes:

- `defaultAgentId: string` (a getter): agent used while no choice is saved — `'agy'` when available, otherwise the first available agent, otherwise `'agy'`;
- `listAgents(): readonly AgentProviderInfo[]`: full catalog (`agentId`, `displayName`) in display order — `agy` (Antigravity), `claude` (Claude Code), `copilot` (GitHub Copilot), `codex` (OpenAI Codex), `cursor` (Cursor) and `opencode` (OpenCode);
- `listAvailableAgents(): readonly AgentProviderInfo[]`: the catalog entries whose CLI resolves, in catalog order;
- `isAgentAvailable(agentId: string): boolean`: whether that agent's CLI resolves; `false` for an unknown ID;
- `create(agentId: string): IAgentPort`: new agent instance, built regardless of the `PATH`; throws `Unknown agent "<id>". Available agents: ...` for an ID outside the catalog.

**CLI resolution**: `AGENT_CLIS` (`constants/agent-clis.constant.ts`) declares each agent's display name, the binaries that identify it, its optional `pathSetting` and `runsWithoutShell` flag — `agy` → `agy`, `claude` → `claude`, `copilot` → `copilot`, `codex` → `codex`, `cursor` → `cursor-agent` or `agent` (`CURSOR_BINARIES`), `opencode` → `opencode`. An agent is available when `IAgentCliResolverPort.resolve(agentId)` returns a path, by the same rule that runs it (see Agent Detection). Availability is evaluated on every call and never cached, so installing an agent while the application runs makes it appear.

The catalog `agentId` equals the `agentName` of the created port, and consumers compare the live port with the chosen
agent through it.

`AgentModule` exports the factory and `IAgentAuthPort`; its adapters start processes through `IProcessRunnerPort`
(`ChildProcessesModule`) and read files through `IFileSystemPort` (`StorageModule`). A singleton `IAgentPort` would make
every conversation share the same ACP session and the same `cwd`.

### Properties

- `agentName: string`: identifier of the concrete agent (`'agy'`, `'claude'`, `'copilot'`, `'codex'`, `'cursor'` or `'opencode'`), equal to the factory `agentId`.
- `lastAgentMessage: string`: the last message of the turn as the agent wrote it, protocol tags included.
- `currentSessionId?: string`: ID of the active ACP session. It is `undefined` without a session, including after a lost transport or a forced cancellation.
- `supportsSteering: boolean`: whether the agent takes text into a running prompt (`_meta.steering.supported` of `initialize`); `false` before `connect()`.
- `keepsSessionDirectory: boolean`: `loadSession` keeps the directory the session was created in and ignores its `cwd` (Antigravity, whose worker per session stays rooted there); `false` for the other adapters, which take the new `cwd` on load. The orchestrator records the folder of such a session and replaces it with a new one when a delegation asks for another folder.
- `supportsHttpMcp: boolean`: whether the agent advertised Streamable HTTP MCP servers in `initialize` (`agentCapabilities.mcpCapabilities.http`); `false` before `connect()`.

### Methods

- `connect(): Promise<void>`: initializes the transport, reads the capabilities (`agentCapabilities.loadSession`, `agentCapabilities.mcpCapabilities.http` and `_meta.steering.supported`) and discovers the configuration options. It is idempotent. If the handshake fails, the subprocess is terminated and the state cleared, allowing a retry. When the subprocess cannot be spawned because its binary does not exist (`ENOENT`), the error is `The <agent> agent CLI was not found in PATH (<spawn error>).`
- `createSession(cwd: string, options?: AgentSessionOptions): Promise<void>`: creates a session (`session/new`) bound to the given directory, with the MCP servers of `options.mcpServers` (`AgentMcpServer`: `name`, `url` and `headers` of a Streamable HTTP server) as ACP `mcpServers` of type `http`. An agent without `supportsHttpMcp` gets none of them: the adapter leaves them out with a debug log, never throws.
- `loadSession(cwd: string, sessionId: string, options?: AgentSessionOptions): Promise<boolean>`: resumes an existing session via `session/load`, with `options.mcpServers` as `createSession` sends them. A new agent process knows none of the servers of the session it loads, so the caller sends them on every load. Returns `false`, without throwing, when the agent does not advertise `loadSession` or when the load fails; returns `true` with `currentSessionId` set. Codex loads a session whose `cwd` no longer exists and quietly runs in the home directory, Antigravity loads it with every tool failing, and Claude Code and Copilot refuse it, so the caller checks that the folder exists before every load and creates a session when it does not (`AgentRoundService`).
- `prompt(text: string): AsyncGenerator<AgentUpdate>`: sends a turn and delivers the consolidated final block.
- `sendSteeringPrompt(text: string): Promise<SteeringOutcome>`: injects text into the running prompt with `_session/steering` and `_meta.steering.idleBehavior = 'promptRequired'`, so an idle agent stays idle. It resolves `injected` when the agent took the text, `not_running` when no prompt was running (the agent answered `promptRequired`, or there is no session), `unsupported` for an agent without steering (nothing is sent) and `failed` for an error or any other answer. Only `injected` delivers the text: on any other outcome the caller still holds it and decides what to do with it.
- `cancel(): Promise<void>`: interrupts the running prompt through the cancellation ladder. With no running prompt it is a no-op, so a late cancellation does not abort the next turn.
- `closeSession(): Promise<void>`: closes the active session, keeping the connection.
- `disconnect(): Promise<void>`: discards the session, terminates the subprocess and clears the cached options.
- `getAvailableModels(): AgentModelState | null`: published models and the active model. Grouped select options are flattened and each value listed once, the first occurrence kept, since some CLIs publish one value twice (Copilot's `auto`).
- `getAvailableEffortsForModel(modelId: string): Promise<AgentEffortState | null>`: the model's effort levels, read in an isolated probe session, which, like the discovery session of `connect()`, attaches no MCP server.
- `setConfig(config: AgentConfig): Promise<void>`: applies model and/or effort to the active session and stores it as the preference for the next sessions.
- `getLastRoundUsage(): Promise<AgentUsage | undefined>`: token usage of the last turn or via fallback.
- `getQuota(): Promise<AgentQuota | undefined>`: the agent's usage limits (`groups` → `buckets` with `window`, `remainingFraction` from 0 to 1 and ISO `resetTime`). Resolves `undefined` when the agent does not expose a quota or the query fails; `AbstractAcpAdapter` returns `undefined` by default. Each adapter that overrides it reads its CLI's or service's own usage source and converts it in a private method of the adapter (sources per agent in [references/acp-adapters.md](references/acp-adapters.md)); OpenCode has no quota.
- `onActivity(listener): () => void`: observes the live feed (thoughts, tools and cancellation).

### SDK-free Types

`AgentUpdate` is `{ kind: 'text'; text: string }` and `AgentToolStatus` is
`'pending' | 'in_progress' | 'completed' | 'failed'`. No type from
`@agentclientprotocol/sdk` appears in the port; the SDK is only imported in
`packages/server/src/modules/agent/{adapters,demux,testing}`.

## Session Lifecycle

```text
connect() ──> loadSession(cwd, id) ──false──> createSession(cwd) ──> prompt(text) ──> closeSession() ──> disconnect()
                     │                                                 │      ▲
                     └──────────────────true───────────────────────────┘      └── cancel()
```

### Resuming with `session/load`

The SDK only builds `ActiveSession` for `session/new`. A loaded session uses
`ResumedSession` (`adapters/resumed-session.ts`), which implements the same `SessionHandle`
(`sessionId`, `prompt`, `nextUpdate`, `dispose`): it receives updates through the global
`session/update` handler and sends the prompt directly via `session/prompt`. The handle is only created after
the `session/load` response, which discards the history the agent replays before it, and it keeps only the
updates that arrive while one of its prompts is pending: Antigravity may answer `session/load` before
its replay ends, and the rest of that replay belongs to no turn.

After creating or loading the session, the adapter applies the returned `configOptions`, the
`sessionConfigPresets()` and the `setConfig` preference.

### Lost Transport

`connect()` registers `exit` and `error` on the subprocess. When either fires, the adapter
logs `agent_process_exited`, discards the session and the transport and clears `currentSessionId`; a
running prompt fails with a transport error. `disconnect()` removes these listeners
before terminating the process, so the shutdown itself is not treated as a crash. The
next `connect()` starts a new process.

### Cancellation Ladder

1. **Immediate notification**: sends `session/cancel` and opens a 5-second window.
2. **Escalation**: with steering, injects the abort prompt (`CANCEL_ABORT_PROMPT_TEXT`) via `_session/steering`, with no activity; without steering, resends `session/cancel`, because a concurrent `session/prompt` would be rejected by the busy agent. Opens a 15-second window.
3. **Forced cancellation**: rejects the turn locally with `PromptCancelledError` and discards the session and the transport. The next turn reconnects and resumes the session with `loadSession`.

## Agent Notices

`connect()` advertises `clientCapabilities.session.notices`, so agents send warnings as `session/update` records of type `notice` instead of message text. `AbstractAcpAdapter` logs them with `logger.warn` as `agent_notice (<severity>): <title>: <description>`; they stay out of activities and of `lastAgentMessage`.

## Streaming Demux and Activities

`AgentStreamDemux` breaks raw ACP notifications down into typed events:

- `agent_thought_chunk`: `{ kind: 'thought', id, text }` activities.
- `tool_call` and `tool_call_update`: `{ kind: 'tool', toolCallId, title, status, details? }` activities. Tool details (arguments, execution parameters, output or errors) are extracted in full from the ACP payload without premature truncation.
- `agent_message_chunk`: narrated as a `thought` activity (`text` whole at every change, `final: true` when the block closes because the agent went on to something else) and accumulated; when `prompt()` closes, the messages joined, one paragraph each, become the final `AgentUpdate` block. Empty responses produce no block. Reasoning chunks are `thought` activities with `reasoning: true` and stay out of the final text.

The demux tells thoughts from tool calls, keeps the messages in order and consolidates what the agent wrote. It
knows nothing of the response protocol: the text it hands over, in activities, `takeFinalText()` and
`lastAgentMessage`, is as the agent wrote it, `<final_response>` and other tags included, and reading the protocol is
the consumer's job.

The demux also keeps a trace of each prompt round (`StreamTrace`: message runs with their id, chunk count, characters and a short SHA-1 of the text, tool calls, and the first chunk shape of each message id), reset with the round by `reset()`. `AbstractAcpAdapter` logs it as `[Stream Trace]` and `[Stream Chunk Shapes]` when the round stops, from `describeTrace()` and `describeChunkShapes()`; the format is in the `logging` skill.

## ACP Adapters

The `AbstractAcpAdapter` base class implements the ACP protocol, sessions and the integration
with the demux. It also provides `agentSpawnOptions(cwd, env?)`, the spawn options of every agent subprocess: the
`cwd`, piped stdio, `settings: AGENT_CLI_SETTINGS` (`AGENT_CLI_CREDENTIAL_STORE` and `CURSOR_API_ENDPOINT`, the settings
the CLIs read from their environment) and the adapter's own variables in `env`.

`ManagedProcessRunnerAdapter` (`child-processes` module) is the `IProcessRunnerPort`: every `spawn`, and so every `run` and `runInteractive`, goes
through `IChildSpawnerPort` (the `child-processes` skill), which gives the child the environment of `IChildEnvironmentPort` (the `child-processes` skill: the server's environment without the
variables of the settings catalog and the ones its shell and package manager exported, `PWD` set to the `cwd`), then the
options' `settings`, `defaults` (variables the server's environment may override) and `env` (variables that win). An
agent depends on the rest to operate (`PATH`, `HOME`, `SSH_AUTH_SOCK`, the agent's own credentials). The spawner also
registers each child with `IChildProcessRegistryPort`, so closing the application ends the ACP subprocesses and login
processes with everything they started, whether or not an adapter disconnected first.

An adapter's `sessionConfigPresets()` are applied to every created or loaded session, by
option category (`model`, `thought_level`, `mode`, `permissions`). A preset whose value the agent
does not publish is logged and ignored.

Every adapter spawns its CLI in `tmpdir()` with `agentSpawnOptions`, and turns interactive approval off, since nobody
answers a permission request in a remote session. Per-CLI details: [references/acp-adapters.md](references/acp-adapters.md).

| Adapter | `agentName` | Runs | Quota source |
|---|---|---|---|
| `AntigravityAdapter` | `agy` | `agy acp --process-per-session --dangerously-skip-permissions` | `agy --output-format json --print /usage` |
| `ClaudeCodeAdapter` | `claude` | the `@agentclientprotocol/claude-agent-acp` adapter | `claude -p /usage` |
| `CopilotAdapter` | `copilot` | `copilot --acp --stdio` with `COPILOT_ALLOW_ALL=true`, so the MCP servers of a project in a folder Copilot has not seen start | `gh api /copilot_internal/user` |
| `CodexAdapter` | `codex` | the `@agentclientprotocol/codex-acp` bridge | `codex app-server` rate limits |
| `CursorAdapter` | `cursor` | `cursor-agent` (or `agent`) with approval flags and `acp` | Cursor dashboard API |
| `OpenCodeAdapter` | `opencode` | `opencode acp` | none |

### ACP Versions

`@agentclientprotocol/claude-agent-acp` and `@agentclientprotocol/codex-acp` always move in mutually compatible versions: each bridge's `@agentclientprotocol/sdk` dependency resolves to the same SDK version declared by the project, leaving a single copy in the lockfile. When updating any of the three, check with `pnpm why @agentclientprotocol/sdk`; if one bridge requires an SDK version outside the other's range, hold the update until both match.

## CLI Login (`IAgentAuthPort`)

`IAgentAuthPort` (`ports/agent-auth.port.ts`, implemented by `CliAgentAuthAdapter`) logs the agent CLIs in and reports
their login state for the channels, for the agents in `AGENT_AUTH_PROVIDERS`: `agy`, `claude`, `copilot`, `codex` and
`cursor` (OpenCode works without a login). `listAuthInfo()` / `getStatus(agentId)` report `authenticated`,
`unauthenticated` or `unknown` from a bounded status probe; `startLogin(agentId, listener)` spawns the CLI's login and
emits `url`, `prompt` and a final `completed`, `failed` or `cancelled`; `submitInput` and `cancelLogin` drive it.
Details per agent: [references/cli-login.md](references/cli-login.md).

- The link, the code and the pasted text are never logged; logs carry the agent id and the outcome only.
- `AGENT_AUTH_ENABLED=false` makes `isEnabled()` false, `listAuthInfo()` empty and `startLogin` throw.

## Agent Detection and Running the User's CLI

The app installs no agent CLI and ships none: the user installs each with its vendor's instructions, and the server
runs the one it finds, never a binary that an npm dependency (the ACP bridges) brings along.

- `IAgentCliResolverPort.resolve(agentId): string | null` (`ports/agent-cli-resolver.port.ts`, `PathAgentCliResolverAdapter`)
  is synchronous, with synchronous reads of a few bytes (`IFileSystemPort.readFileStart`, `readTextSync`), so
  `IAgentPortFactory` keeps its signatures. It is driven by the data of `AGENT_CLIS`, with no branch per agent: a CLI
  with a `pathSetting` (`codex`: `CODEX_PATH`) takes that path first when the file is readable (a path that does not
  exist falls through to the `PATH` lookup); then the first of its `binaries` that `resolveInPath` finds is the path,
  which a CLI with `runsWithoutShell` (`claude`) hands to `WindowsShimService.runnable` first (the Claude Code rule
  below). `StubAgentCliResolver` is the test double.
- **Claude Code rule** (`WindowsShimService`, `services/windows-shim.service.ts`): not on the `PATH` → not installed. A `.exe` counts only when its first two bytes are `MZ`,
  because the npm package ships a text placeholder until its postinstall script replaces it. A `.cmd` or `.bat` shim
  is replaced by its target, the last quoted `"%dp0%\…"` or `"%~dp0\…"` path, followed through at most three shims
  (yarn); the final target must be a readable `.exe` that passes the `MZ` check, or a `.js`. Anything else is not
  installed. Any other path is used as it is. The Claude Agent SDK runs a `.js` target with the `node` of the `PATH`,
  the machine's own (the desktop app's Node.js is on no `PATH`), which an npm install of Claude Code implies.
- **Codex on Windows keeps its `.cmd` shim.** `@agentclientprotocol/codex-acp` 2.5.0 spawns `CODEX_PATH` with
  `spawn(codexPath, args, { shell: process.platform === "win32" })` (`dist/index.js`, next to
  `const codexPath = process.env["CODEX_PATH"] ?? "codex"`), so a `codex.cmd` runs through `cmd.exe`; only the Claude
  Agent SDK runs its path without a shell, which is why only `claude` (`runsWithoutShell`) follows a shim to its target. Re-check this line when
  the bridge is upgraded.
- `AbstractAcpAdapter` receives the resolver. `requireCli()` returns the path or throws `AgentCliMissingError` (in
  `ports/agent.port.ts`) with the display name: "Claude Code is not installed on this computer. Install it, then press
  Check again in Settings › Agents." `spawnAgentProcess()` calls it before spawning and `connect()` passes the error
  on unchanged, without the transport-error prefix, since the agent never ran.
- `ClaudeCodeAdapter` sets `CLAUDE_CODE_EXECUTABLE` to the resolved path, replacing one inherited from the server's
  environment (a Claude Code session that started the server exports its own); `CodexAdapter` sets `CODEX_PATH`. The
  quota probes run the resolved Codex path, and `claude -p /usage` by name.
- `ChildSpawnerService` spawns through `cross-spawn` on Windows, so an npm `.cmd` shim runs with its arguments
  quoted for `cmd.exe` (Node.js refuses a `.cmd` without a shell). This covers every CLI spawn, the login and probe
  spawns of `cli-agent-auth.adapter.ts` included. Quoting for `cmd.exe` cannot make arbitrary text safe, so **the
  arguments of a CLI spawn never carry user data**: prompts, attachments and file contents travel over stdin or ACP, and
  the arguments are constants (`['--acp', '--stdio']`, `['app-server']`, the login and probe arguments of the provider
  table). No call site passes user text as an argument to a CLI; the one command built from user text, `/shell`, runs
  `sh -c <command>` on purpose.
- `ListAgentAvailabilityUseCase.execute({ refresh })` awaits `IUserPathPort.refresh()` first when asked (else `settled()`, the read still running from startup), and returns
  `{ agentId, displayName, installed, instructionsUrl }` for every agent of `listAgents()`; the path stays on the
  server. `AGENT_INSTALL_INSTRUCTIONS` (`constants/agent-install-instructions.constant.ts`) holds each vendor's install
  page by `agentId`. The web channel serves it as `agents.availability`.

Docker installs the agents of `ARC_AGENTS` in `docker-entrypoint.sh`, and the image links no binary from the
dependencies.

- `RequirementCatalogService` holds what this system offers for a missing requirement, from the tables of
  `constants/requirements.constant.ts`: `platform()` (the machine's; specs use `StubRequirementCatalog`),
  `installers()` (`REQUIREMENT_INSTALLERS` by platform: name, command and arguments), `gitProbe()` (`GIT_PROBES`:
  on macOS `xcode-select -p` must also succeed, since `/usr/bin/git` is a stub until the Command Line Tools are
  there), `gitHint()` (`GIT_HINTS` by
  platform), `nodeMissingHint()`, `nodeNotRunningHint()`, `nodeOutdatedHint(version)` (the version manager of `NODE_VERSION_MANAGERS` by
  platform: nvm-windows on Windows, nvm elsewhere) and `pnpmHint()`. Both use cases read it, so a platform is added in
  one table.
- `IGitAvailabilityPort` (`PathGitAvailabilityAdapter`, exported for the projects module) says whether a `git` runs:
  on the `PATH` (`IFileSystemPort.isInPath`) and, where `gitProbe()` names a command, that command succeeding.
- `CheckRequirementsUseCase.execute({ refresh, onServerMachine })` reports the tools of the machine that the projects
  run, all from the user's `PATH` (`IFileSystemPort.isInPath`); ARC runs without them, and each check carries a coded
  hint: `git`, from `IGitAvailabilityPort` (`requirement.gitWithXcode`, `requirement.gitForWindows`, `requirement.gitWithPackageManager`); Node.js,
  whose `node --version` (through `IProcessRunnerPort`, 10 s) must be `NODE_MINIMUM_MAJOR` (24) or newer and is
  reported as `version` (`requirement.nodeDownload` when it is missing, `requirement.nodeNotRunning` when it is on the `PATH` but
  does not run or prints no version, `requirement.nodeOutdated`
  when it is older); and `pnpm` (`requirement.pnpmInstall`). It offers the installers of the platform while `git` is
  missing.
  `InstallRequirementUseCase.execute(name, { onServerMachine })` runs the command of the installer of that name
  through `IProcessRunnerPort` (`xcode-select --install` on macOS) and refuses with `requirement.unavailable` a name
  the platform has no installer for. An installer opens its window on the server's machine, so for a requester not on
  it (`RequirementRequester.onServerMachine` false) the check offers no installer and the install refuses with
  `requirement.notOnThisMachine`. The web channel serves both as `requirements.*`.

## Prescriptive Rules

- **Do not instantiate adapters directly in use cases**: obtain instances via `@Inject(IAgentPortFactory)` and `create(agentId)`.
- **A new agent enters through the factory**: a new adapter extends `AbstractAcpAdapter`, uses `agentSpawnOptions` when spawning and is registered in the `AcpAgentPortFactoryAdapter` catalog with an `agentId` equal to its `agentName`, and its display name, `binaries` and, when it needs them, `pathSetting` and `runsWithoutShell` in `AGENT_CLIS`. It takes its CLI from `requireCli()`, never from a name looked up by the process.
- **A new agent with a CLI login joins `AGENT_AUTH_PROVIDERS`** with its login arguments and a status probe verified against the installed CLI.
- **Offer only available agents**: consumers that present choices use `listAvailableAgents()`; `listAgents()` is the full catalog for resolving names.
- **Do not couple the core to the ACP SDK**: use cases handle only the types from `agent.port.ts`.
- **I/O isolation in concrete adapters**: file system and processes go through `IFileSystemPort` and `IProcessRunnerPort`.
- **Mandatory resource cleanup**: ensure `closeSession()` or `disconnect()` in `finally` blocks or when disposing of orchestration resources.
