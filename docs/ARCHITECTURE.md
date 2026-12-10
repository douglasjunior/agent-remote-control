# Architecture

A NestJS application built on **Clean Architecture with Ports & Adapters** and **Use Cases**. Business rules are fully decoupled from technology details (Discord.js, WebSocket and WebRTC, the ACP SDK, the file system and command execution), and the code is structured as autonomous vertical modules in `packages/server/src/modules/`:

- **`agent`** (`packages/server/src/modules/agent`): integration layer with AI agents over ACP. Provides the `IAgentPort` port, the `AbstractAcpAdapter` base adapter, the real-time stream demultiplexer `AgentStreamDemux`, the `AcpAgentPortFactoryAdapter` factory and the concrete adapters `AntigravityAdapter` (Google Antigravity CLI through its native ACP mode `agy acp`), `ClaudeCodeAdapter` (Claude Code CLI through the official ACP adapter `@agentclientprotocol/claude-agent-acp`), `CodexAdapter` (OpenAI Codex CLI through `@agentclientprotocol/codex-acp`), `CopilotAdapter` (GitHub Copilot CLI through its native ACP mode `copilot --acp`) `CursorAdapter` (Cursor CLI through its native ACP mode) and `OpenCodeAdapter` (OpenCode CLI through its native ACP mode `opencode acp`).
- **`orchestrator`** (`packages/server/src/modules/orchestrator`): channel-agnostic orchestration engine. Contains the `ExecuteAgentTurnUseCase` and `CancelAgentTurnUseCase` use cases, session persistence management (`ISessionStorePort`) and reactive event coordination.
- **`agent-definitions`** (`packages/server/src/modules/agent-definitions`): registry and parameterization of agent personas (`AgentRegistryService`): **CEO**, **Product Owner**, **UX/UI Designer**, **Tech Lead**, **Developer**, **Code Reviewer**, **QA**, **Git Ops** and **IT Support**, with the skills each one reads on demand.
- **`workspace`** (`packages/server/src/modules/workspace`): the workspaces root (`IWorkspacePort`), its file search and uploads, and the task folders (`ITaskFoldersPort`): one git worktree per task under the hidden `.worktrees/` folder, prepared with the git-ignored files and the set-up command a project lists in `.arc/project.json`.
- **`web`** (`packages/server/src/modules/web`): primary input adapter of the web interface. Authenticates every connection with the access token, local over WebSocket or remote over WebRTC, and serves the conversations, the board, the skills and the agent login.
- **`remote`** (`packages/server/src/modules/remote`): remote access. Keeps the host's certificate, registers it with the signaling server and answers browsers that prove the access token with a WebRTC data channel handed to the web channel.
- **`way-in`** (`packages/server/src/modules/way-in`): how to reach the web app, announced at startup and on every change: the banner printed straight to the terminal (never to the logs), with a QR code, the link to open and the access token, each explained; under an app that supervises the server, none is printed: the app's window signs in by itself and shows the remote link. The LAN links (one per IPv4 address of the machine) also reach a page on the server's machine that asks for them, which Settings › Network shows below the listen address.
- **`host-supervisor`** (`packages/server/src/modules/host-supervisor`): the IPC channel to the app that started the server with `child_process.fork`, such as the desktop app: `ready` with the port and the token once the server listens, `restart`, native notifications, `activity` with the turns running (which a restart to update would stop) and `shutdown`.
- **`discord`** (`packages/server/src/modules/discord`): primary input adapter through the Discord Bot (Discord.js). Manages context threads, real-time activity streaming (thoughts and tool calls) and delivery of formatted final answers.


## Meet the team

Every conversation is handled by a **CEO** agent that never touches the code itself: it talks to you, turns each request into tasks on the conversation's board (or adds it to an open one), and routes each task through its statuses (backlog, ready, in progress, in review, changes requested, approved, in testing, tested, done), delegating it to the agent its status calls for. The server moves the status itself as each agent starts and answers with its verdict.

| Role | What it does |
|---|---|
| 🧭 **CEO** | Talks with you, scopes requests, delegates all hands-on work and reviews the results. |
| 🧑‍💼 **Product Owner** | Product discovery: requirements, business rules, flows and acceptance criteria. Interviews you until no loose end is left, then writes them as a feature and its tasks on the board. |
| 🎨 **UX/UI Designer** | Visual direction, screens, flows and every interaction state, responsive and accessible, proven in a working prototype on a `design/` branch that is never merged: in the project's own stack and design system, or a self-contained HTML page for a new idea. Writes the design on the task for the developer to follow. |
| 🧠 **Tech Lead** | Architecture analysis, investigations, trade-offs and the technical solution of each task, splitting large work into dependent tasks. |
| 🛠️ **Developer** | Implementation, refactoring, bug fixing, tests and local commits, following the target project's own conventions. |
| 🔍 **Code Reviewer** | Unbiased review in a fresh session of the task's pull request, or of its branch locally when there is no PR, against the task, project conventions, security and correctness. Relies on the PR pipeline instead of running the project, records its findings on the task (and publishes them on the PR when there is one) and approves or requests changes. |
| 🧪 **QA** | Tests the reviewed work in practice: runs the app from the task's branch and exercises its acceptance criteria and test cases like a real user or client, with Playwright for web interfaces and APIs and mobile-mcp for mobile apps. Never touches the code; records a test report on the task and passes or fails it. |
| 🖥️ **IT Support** | Sets up and fixes the machine: installs programs and SDKs, changes system settings and environment variables, starts the services an environment needs. The CEO only suggests it; it investigates first, then asks you to approve a plan in plain language and changes nothing before you do. |
| 🔀 **Git Ops** | Clones and locates repositories, pulls, pushes, rebases, opens pull requests and sets up SSH keys. |

Agents keep their prompts lean and read **skills** on demand: each one receives the catalog of its role's skills (a name and when to use it) and asks for the full content when a task calls for it, like QA reading how to test a web interface before testing one, or the CEO reading how to run the board. Each skill declares the roles whose catalog lists it, and any agent reads any skill by name, so a task can point an agent at a skill of another role.

The easiest way to add a skill is to ask the CEO: *"create a skill that teaches QA how to test Electron apps"*. It checks the existing skills, asks what it needs to know and saves the skill in the expected shape. You can also write one yourself, or replace a built-in one by its name, in `DATA_DIR/skills/<skill-name>/SKILL.md`:

```markdown
---
description: Testing an Electron desktop app in practice with Playwright. Read before testing any Electron app.
roles: QA, DEVELOPER
---

# Testing an Electron App
...
```

No restart is needed: an edited skill is read fresh the next time an agent asks for it, and a new one joins the catalog of the agent's next session, or of its next prompt when that session is resumed.


## How it works

```mermaid
flowchart LR
    U(["📱 You"]) -->|browser, local or remote| W["Web interface"]
    U -->|message| D["Discord Bot"]
    W --> O["Orchestrator<br/>turns · queue<br/>sessions"]
    D --> O
    O --> CEO{{"🧭 CEO"}}
    CEO --> PO["Product Owner"]
    CEO --> UX["UX/UI Designer"]
    CEO --> TL["Tech Lead"]
    CEO --> DEV["Developer"]
    CEO --> CR["Code Reviewer"]
    CEO --> QA["QA"]
    CEO --> GIT["Git Ops"]
    PO & UX & TL & DEV & CR & QA & GIT --> CLI["Agent CLI over ACP<br/>Claude Code · Codex<br/>Copilot · Cursor<br/>Antigravity · OpenCode"]
    CLI --> WS[("Workspace<br/>your repositories")]
    O -.->|live activity<br/>+ final answer| W & D
```

Every persona runs on the agent CLI you selected, over the [Agent Client Protocol](https://agentclientprotocol.com). The orchestrator keeps a queue per conversation, persists ACP sessions per role and project, and streams every thought and tool call back to the channel.

<details>
<summary><b>Full request lifecycle (sequence diagram)</b></summary>

```mermaid
sequenceDiagram
    autonumber
    actor User as User (Discord)
    participant DiscordBot as Discord Bot Handler
    participant Orchestrator as ExecuteAgentTurnUseCase
    participant AgentRegistry as AgentRegistryService
    participant AgentPort as IAgentPort (AntigravityAdapter / ClaudeCodeAdapter / CopilotAdapter / CodexAdapter / CursorAdapter / OpenCodeAdapter)
    participant Demux as AgentStreamDemux
    participant Workspace as Workspace (Files / Git)
    participant AgentBridge as agy acp / claude-agent-acp

    User->>DiscordBot: Sends message (@bot or command)
    DiscordBot->>DiscordBot: Creates / binds the session Thread in Discord
    DiscordBot->>Orchestrator: execute({ channelId, threadId, prompt, onActivity })

    Orchestrator->>AgentRegistry: getSystemPrompt('CEO', 'TECH_LEAD', 'DEVELOPER', ...)
    AgentRegistry-->>Orchestrator: Returns agent instructions and the re-entry note of a resumed session

    Orchestrator->>AgentPort: connect() & createSession(workspacePath)
    AgentPort->>AgentBridge: Starts ACP subprocess / session handshake

    Orchestrator->>AgentPort: prompt(promptWithInstructions)

    loop Turn Execution Streaming
        AgentBridge-->>AgentPort: ACP notifications (ndjson)
        AgentPort->>Demux: Processes event chunks

        alt Thought Block
            Demux-->>DiscordBot: Emits activity: thought
            DiscordBot->>User: Updates reasoning embed in the Thread
        else Tool Call (Git / Files)
            Demux-->>DiscordBot: Emits activity: tool (in_progress)
            DiscordBot->>User: Shows tool status (e.g. "Running git clone...")
            AgentBridge->>Workspace: Runs command (clone / checkout / edit)
            Workspace-->>AgentBridge: Tool output
            Demux-->>DiscordBot: Emits activity: tool (completed)
            DiscordBot->>User: Updates tool status (e.g. "✅ git clone completed")
        end
    end

    AgentBridge-->>AgentPort: Final turn event (result + usage)
    AgentPort-->>Orchestrator: Consolidated agent message + token metrics
    Orchestrator-->>DiscordBot: TurnResult (completed)
    DiscordBot->>User: Posts the consolidated final answer in the Thread
```

</details>
