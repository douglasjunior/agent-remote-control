<p align="center">
  <img src=".github/assets/banner.svg" alt="Agent Remote Control: your AI dev team, one message away. The CEO agent delegates to the Product Owner, Tech Lead, Developer, Code Reviewer and Git Ops agents while a Discord thread shows each step finishing, up to an opened pull request." width="100%">
</p>

<p align="center">
  Send a message from anywhere and a team of specialized AI coding agents, running on <em>your</em> machine with the CLIs <em>you</em> already use, scopes the request, plans it, writes the code, reviews it and opens the pull request.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/github/license/douglasjunior/agent-remote-control?style=flat-square&color=7C3AED" alt="MIT License"></a>
  <a href="https://agentclientprotocol.com"><img src="https://img.shields.io/badge/protocol-ACP-0EA5E9?style=flat-square" alt="Agent Client Protocol"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D24-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 24">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript strict">
  <img src="https://img.shields.io/badge/built_with-NestJS-E0234E?style=flat-square&logo=nestjs&logoColor=white" alt="Built with NestJS">
  <img src="https://img.shields.io/badge/Discord-bot-5865F2?style=flat-square&logo=discord&logoColor=white" alt="Discord bot">
  <img src="https://img.shields.io/badge/remote_access-WebRTC-0F766E?style=flat-square&logo=webrtc&logoColor=white" alt="Remote access over WebRTC">
  <a href="https://github.com/douglasjunior/agent-remote-control/pulls"><img src="https://img.shields.io/badge/PRs-welcome-22C55E?style=flat-square" alt="PRs welcome"></a>
</p>

<p align="center">
  <a href="#-quick-start"><b>Quick Start</b></a> ·
  <a href="#-why-agent-remote-control">Why</a> ·
  <a href="#-web-interface">Web</a> ·
  <a href="#️-remote-access">Remote Access</a> ·
  <a href="#-supported-agents">Agents</a> ·
  <a href="#-meet-the-team">The Team</a> ·
  <a href="#-how-it-works">How It Works</a> ·
  <a href="#-discord-setup">Discord Setup</a> ·
  <a href="#-contributing">Contributing</a>
</p>

---

## 💡 Why Agent Remote Control?

AI coding agents are incredible, as long as you are sitting in front of the terminal that runs them. **Agent Remote Control takes the desk out of the equation.** It plugs Claude Code, Codex, Copilot, Cursor, Antigravity and OpenCode into a web interface you can open from any browser in the world, and into Discord, wraps them in a team of specialized personas and lets you drive real work on real repositories from your phone.

- 📱 **Code from anywhere.** On the couch, on the train or in the coffee line: if you can open a browser or Discord, you can ship.
- 🛰️ **Your machine, one link away.** Turn on [remote access](#️-remote-access) and the server prints a link: open it on your phone and the browser talks to your machine over an end-to-end encrypted WebRTC channel, with no port to open and no VPN.
- 👥 **A team, not a single agent.** A CEO agent talks to you, scopes the request and delegates to a Product Owner, UX/UI Designer, Tech Lead, Developer, Code Reviewer, QA and Git Ops agent, and, only when you agree, to an IT Support agent, in parallel when it can.
- 🔌 **Bring your own agent.** Five agent CLIs supported out of the box. Switch with `/agent`, pick the model and effort with `/model`, tune each persona separately with `/profiles`, save the whole team as a **squad** and apply it to a conversation in one go (`/squad`), and every agent keeps its own session.
- 🏠 **Self-hosted, your credentials.** Repositories, SSH keys and CLI logins stay on your machine. No hosted middleman and no extra API keys: it reuses the subscriptions you already have.
- 👀 **Watch it work, live.** Reasoning and tool calls stream into the web feed and the Discord thread as they happen.
- 📋 **A board per mission.** Every conversation keeps a board of features and tasks, as a tree or a kanban in the web interface. The Product Owner writes the business side, the UX/UI Designer the design with a working prototype, the Tech Lead the technical solution, the Developer implements, Git Ops links the pull request, the Code Reviewer reviews it and QA tests it in practice, each agent reading and writing the task itself, one agent per task at a time, with the full history of every change. You can create tasks yourself too, and send simple ones straight to development.
- 🙋 **Agents ask, you answer.** When something is ambiguous, agents ask you questions one at a time, right in the chat.
- 🧵 **One thread, one task.** Each server thread is an isolated session; DMs keep a continuous one. Sessions survive restarts and resume where they stopped.
- 🛑 **Steer or stop anytime.** Send a follow-up while Claude Code works to steer it, or `/cancel` to abort the turn.
- 🌍 **Speaks your language.** Answers follow the language you write in; agents talk to each other in English.
- 🧱 **Built to be extended.** Clean Architecture with Ports & Adapters: the web interface and Discord are channels, ACP is the agent contract, and new channels or agents are adapters away.

## 🚀 Quick Start

You need **Node.js 24+**, **Git** and at least one [supported agent CLI](#-supported-agents) installed and logged in. A [Discord bot token](#-discord-setup) is needed only for the Discord bot; the [web interface](#-web-interface) works without it.

```bash
git clone https://github.com/douglasjunior/agent-remote-control.git
cd agent-remote-control
pnpm install                 # pnpm is pinned through the packageManager field
cp .env.example .env         # then set DISCORD_BOT_TOKEN to use the Discord bot
pnpm dev                     # server and web interface together
```

To use the browser, follow [Web interface](#-web-interface), and [Remote access](#️-remote-access) to reach it from another network. To use Discord, invite the bot to your server ([step by step](#step-4-invite-the-bot-to-the-server)), send it a DM or mention it in a channel, pick the agent, model and effort from the numbered menu, and watch your task run.

> [!WARNING]
> **The agents run with full autonomy on the host machine.** Claude Code runs in `bypassPermissions` mode, Copilot with `allow_all`, and Codex and Cursor without approvals or sandbox. Anyone who can message the bot can execute commands with your credentials. Keep the bot in a **private server** with people you trust, and consider running it on a dedicated machine, VM or container. The same applies to the **web access token**: whoever has it can run agents on the host, so never share it or expose the server port to untrusted networks.

## 🌐 Web interface

A browser interface to chat with the agents without Discord. The interface lives in `packages/web-app`, and `packages/web` is the browser entry that builds it; it talks to the server over a WebSocket at `/ws`.

1. **Start the server** (`pnpm dev:server`, or `pnpm dev` to start the server and the web app together).
2. **Read the startup banner** the server prints, apart from its logs: a QR code, the link to open (with remote access off, your LAN address, so a phone on the same Wi-Fi can scan it) and the access token. The token is also in `DATA_DIR/web/access-token`. In Docker, run `docker logs <container>`.
3. **Open the web app** and paste the token on first use. A `#token=<token>` fragment in the URL also works; it is stored and removed from the address bar.

Conversations are listed in the left sidebar, where each one can be renamed or archived from its menu; archived ones move to a collapsed group at the end of the list and still open. The book icon in the header opens the **skills** the agents read, with the roles that read each one and its full content; a custom skill has an "Ask the CEO" button that opens a conversation asking for a change to it, and a Delete button. Each skill an agent reads or writes shows in its activity, in the web feed and in the Discord thread, and the squad panel shows the agent, model and effort of each role. The gear icon opens the **settings**: the Discord bot token (with a button that tests it before saving), the remote access, the timeouts and limits, the speech-to-text and the language agents write to you in, each showing whether its value was saved there, comes from an environment variable or is the default (see [Environment Variables](#️-environment-variables)).

The **Settings** button of a conversation (the gear in its squad panel) sets the agent, model and effort of every role, or of one role at a time. A **squad** saves those choices for the whole team: pick one in "Apply squad" and every role it sets takes its agent, model and effort, while the roles it leaves out stay as they are; you can still change any role afterwards, and the sheet then shows the squad as customized. "Save as squad" turns the conversation's choices into a new squad, and "Manage squads" (also on the settings page) opens the squads page, where each squad is created, edited or deleted. The squad marked "Default for new conversations" is what every new conversation starts with; without one, a new conversation takes the choices of the most recently configured one. Editing a squad later leaves the conversations that applied it as they are.

**First run.** Until an agent is signed in, the web app opens a short wizard: it checks that `git` is installed (on macOS it can open the Xcode Command Line Tools installer), lists the agents found, links to the install instructions of the missing ones and signs in to one, turns on remote access to show the QR code that pairs a phone, and opens the "New project" dialog. You can skip it; the choice is remembered in the browser. Settings › Agents lists each agent CLI as installed (with its version) or not installed (with a link to its install instructions), and "Check again" looks for them again.

**Projects and preview.** The "New project" button of the home screen creates a project from a template: today the **Web app** (Vite, React, React Router, Tailwind CSS and shadcn/ui, in `packages/server/templates/web-app`). The server copies it into `WORKSPACE_DIR/<name>`, starts a repository on `main` with a first commit and runs `pnpm install` there, so `pnpm` must be available on the machine that runs the server (the Docker image enables it through Corepack). The monitor icon in the conversation header opens the **preview** beside the chat: it opens the dev server of the chosen project on a free port of `127.0.0.1` and shows it in a frame, with reload and open in a new tab. A project that is not from a template needs a dev command that an agent records for it (with `{port}` where the port goes; the panel offers to ask the CEO); the server never guesses a package manager. A failure shows the step that failed and its whole log, with "Try again" and "Request a fix". The preview works from a page opened on the same machine as the server (`localhost`); remote access shows that the preview is on that computer. It stops after `PREVIEW_IDLE_TIMEOUT_MS` without the panel open and when the server stops, and an open panel starts it again.

| Mode | Command | URL |
|---|---|---|
| Development | `pnpm dev:web` | `http://localhost:5173` |
| Production build | `pnpm build && pnpm preview:web` | `http://localhost:5173` |
| Production (server) | `WEB_STATIC_DIR=packages/web/dist`, the server serves the build on `PORT` (the Docker image does) | `http://localhost:3000` |
| Production (nginx) | nginx serving `packages/web/dist` | your domain |

Rsbuild (`dev` and `preview`) proxies `/ws` and `/health` to the server, using the `PORT` from the root `.env` (default `3000`), so the browser sees a single origin and the server's origin check passes. If the web app reaches the server directly instead, list its origin in `WEB_ALLOWED_ORIGINS`.

**nginx example**

```nginx
server {
  listen 80;
  server_name arc.example.com;

  root /srv/agent-remote-control/web;   # a copy of packages/web/dist
  index index.html;

  location / {
    try_files $uri /index.html;
  }

  location /ws {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
  }

  location /health {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
  }
}
```

| Variable | Description | Default |
|---|---|---|
| `WEB_ENABLED` | Set to `false` to leave the web channel out of the server | `true` |
| `WEB_ACCESS_TOKEN` | Access token; generated into `DATA_DIR/web/access-token` when empty | *(generated)* |
| `WEB_ALLOWED_ORIGINS` | Extra origins (comma-separated, such as `https://arc.example.com`; the desktop app passes `app://arc`) allowed to open the WebSocket | *(same origin only)* |
| `WEB_UPLOAD_MAX_MB` | Largest file a message from the web may attach, in MB (up to `1024`) | `10` |
| `WEB_MAX_ATTACHMENTS` | Files a message from the web may attach (up to `100`) | `10` |
| `PUSH_ENABLED` | Set to `false` to stop sending push notifications to the devices that subscribed (see [Push notifications](#-push-notifications)) | `true` |
| `WEB_STATIC_DIR` | Directory with the built web app (`packages/web/dist`); the server serves it on `PORT`, at the same origin as `/ws`. The Docker image sets it | *(not served)* |

## 🛰️ Remote access

Reach your server from any browser in the world, with no port to open on your router and no VPN. Remote access is **off by default**: set `REMOTE_URL` in the environment and `REMOTE_ENABLED=true`, or turn `REMOTE_ENABLED` on from the settings page of the web interface, and the startup banner shows the link as a QR code and as text:

```text
<REMOTE_URL>/i/<instance id>#fp=<certificate fingerprint>&token=<access token>
```

Opening it loads the web app from the signaling server, which only introduces your browser to your server. They then talk over a WebRTC data channel, directly when the networks allow it and through a TURN relay when they do not, encrypted end to end either way. The connection badge in the header shows which of the two carries it (or the WebSocket, for the local web interface).

- **Keep the link private.** It carries the access token, like a `#token=` link.
- **Pair a phone with a QR code.** The "Open on another device" button in the top bar (and Settings > Advanced > Remote access) shows the code once remote access is on, and from a conversation the phone opens that same conversation: scan it with the phone's camera and the page opens already signed in. The code is drawn by the web app itself, so the link goes to no other service.
- **The link pins your server.** The page refuses any server that does not present the certificate whose fingerprint the link carries, and the instance id derives from that certificate, so not even the signaling server can stand in for yours.
- **The token stays between the browser and your server.** Before your server spends anything on a browser, the browser proves it holds the token with a code bound to its own certificate, which the signaling server relays without learning the token. Each wrong proof makes the next ones from the same address wait longer.
- **A strong token is required.** Remote access stays off when `WEB_ACCESS_TOKEN` holds fewer than 32 characters; leave it empty to use the generated one.
- **The link survives restarts.** The certificate and its key live in `DATA_DIR/remote`; delete that folder for a new link.

> [!IMPORTANT]
> **Remote access trusts the operator of the signaling server.** The page that opens the link comes from `REMOTE_URL`, and whoever operates that server could serve a page that reads the access token. That is why `REMOTE_URL` has no default: point it at a server you trust, or [host your own](docs/remote-access.md).

**Public signaling server.** The author of this project runs a public signaling server, with a TURN relay, that anyone may use **at their own risk**:

```env
REMOTE_URL=https://arc-p2p-server.arc.douglasjunior.work
```

It stores nothing: it has no database, it keeps the servers online and the connections being negotiated in memory only, and it never sees your conversations, which travel end to end encrypted between your browser and your server, through the relay included. Its logs record only connection events, such as instance ids and the addresses its rate limits refuse, never your access token or your messages.

> [!WARNING]
> **Disclaimer.** The public signaling server and TURN relay are provided free of charge, "as is", without warranty of any kind, express or implied, including availability, capacity, performance, security or fitness for a particular purpose. They may be changed, rate limited, suspended or shut down at any time, without notice. Using them means trusting their operator with the page that reads your access token, which controls agents that run commands on your machine. In no event shall the author be liable for any claim, damage or other liability, including unauthorized access to your machine, loss of data or interruption of service, arising from or in connection with their use. If you do not accept these terms, do not use them: [host your own](docs/remote-access.md).

| Variable | Description | Default |
|---|---|---|
| `REMOTE_ENABLED` | Set to `true` to reach this server through the signaling server | `false` |
| `REMOTE_URL` | HTTPS URL of the signaling server that introduces browsers to this server and serves the web app of the link; plain HTTP only for `localhost` | *(required with remote access)* |

[Self-hosting the signaling server and the TURN relay](docs/remote-access.md) covers `packages/p2p-server`, coturn and their deployment with CapRover.

## 🔔 Push notifications

A device can get a notification when an agent asks you a question, a turn ends, or an agent stops because its CLI cannot start, it needs a login, hit its usage limit or failed, even with the page closed. Open **Settings > General** on the device and choose **Notify me on this device**: the browser asks for the permission and subscribes to the push service of its vendor. The server sends each push itself, signed with its own keys (kept in `DATA_DIR/push/vapid.json`); no server of this project takes part. A push carries only a type and a conversation id, so the push service of the vendor sees metadata and never content. Set `PUSH_ENABLED=false`, or turn it off in the settings, to send nothing. [Remote access](docs/remote-access.md#push-notifications) lists the hosts the server calls.

## 🤖 Supported Agents

| Agent | Command on `PATH` | How it connects | Setup |
|---|---|---|---|
| **Claude Code** | `claude` | Official ACP adapter [`@agentclientprotocol/claude-agent-acp`](https://www.npmjs.com/package/@agentclientprotocol/claude-agent-acp) (bundled) | Log in from the web interface or with `/agent-auth` |
| **OpenAI Codex** | `codex` | ACP adapter [`@agentclientprotocol/codex-acp`](https://www.npmjs.com/package/@agentclientprotocol/codex-acp) (bundled) | Log in from the web interface or with `/agent-auth` |
| **GitHub Copilot** | `copilot` | Native ACP mode (`copilot --acp`) | Log in from the web interface or with `/agent-auth` |
| **Cursor** | `cursor-agent` or `agent` | Native ACP mode (`cursor-agent acp`) | Log in from the web interface or with `/agent-auth` |
| **Google Antigravity** | `agy` | Native ACP mode (`agy acp`) | Log in from the web interface or with `/agent-auth` |
| **OpenCode** | `opencode` | Native ACP mode (`opencode acp`) | Works with its free and local models without a login |

You only need one of them. An agent is listed only when its command is on the `PATH` (the app installs none: each agent is installed with its vendor's instructions, linked from Settings › Agents). The bot lists the available agents on the first message and you can switch at any time with `/agent`; an agent installed while the bot runs shows up on the next listing.

## 👥 Meet the Team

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

Agents keep their prompts lean and read **skills** on demand: each one receives the catalog of the skills its role may read (a name and when to use it) and asks for the full content when a task calls for it, like QA reading how to test a web interface before testing one, or the CEO reading how to run the board. Each skill declares the roles that read it.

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

## 🧠 How It Works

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

---

## 📋 Prerequisites

- **Node.js** `>=24`
- **pnpm**: the repository pins its version in the `packageManager` field, so `corepack enable` is enough.
- **Git** installed and configured
- At least one agent installed and authenticated, with its command on the `PATH` (an agent without it is not offered):
  - **Claude Code CLI** (`claude` on the `PATH`, installed and authenticated by the user). The official ACP adapter `@agentclientprotocol/claude-agent-acp` ships with the dependencies and always runs the `claude` the server finds on the machine, never a binary bundled with an npm dependency. Claude Code sessions load the user's settings (`~/.claude/settings.json`, `CLAUDE.md`, hooks and skills) and run in `bypassPermissions` mode, which Claude Code refuses when the process runs as `root` without `IS_SANDBOX=1`;
  - **OpenAI Codex CLI** (`codex` on the `PATH`, authenticated with `codex login`). The ACP adapter `@agentclientprotocol/codex-acp` ships with the dependencies and runs the `codex` the server finds (`CODEX_PATH` first, then the `PATH`); sessions run in full-access mode, with no approval requests and no sandbox;
  - **GitHub Copilot CLI** (`copilot` on the `PATH`, authenticated with `copilot login`). Sessions run with tool autonomy (`allow_all`) enabled;
  - **Cursor CLI** (`cursor-agent` or `agent` on the `PATH`, authenticated with `cursor-agent login`). Sessions run without interactive approvals and without a sandbox;
  - **Google Antigravity CLI** (`agy` on the `PATH`);
  - **OpenCode CLI** (`opencode` on the `PATH`). It starts a background service of its own (`opencode serve --service`, port `49374`) that outlives the CLI, so run it with a stable `HOME`.

## ⚙️ Environment Variables

Copy the example file to `.env` at the project root and configure your credentials:

```bash
cp .env.example .env
```

The variables marked **Yes** in the last column are also changed from the **settings page** of the web interface (the gear icon in the header), without editing `.env`: a value saved there takes precedence over the variable, which takes precedence over the default, and "Reset to default" brings the variable or the default back. Those marked **on restart** apply when the server starts again: the page lists them and, when the server runs in Docker or under the desktop app, offers "Restart now". The page refuses a change that would lock you out: the web interface and the Discord bot both off, listening on `127.0.0.1` from another device of the network, leaving the page's own origin out of `WEB_ALLOWED_ORIGINS`, a port another program uses, or a projects folder the server cannot write. Those marked **Read-only** locate the database, the env file or what the desktop app ships, so only their environment variable sets them: the page shows their value and where it comes from. A variable set to an empty value counts as set: `DISCORD_BOT_TOKEN=` in the environment keeps the bot off whatever `.env` says.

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
| `STT_PROVIDER` | Speech-to-text provider for audio attachments and voice messages: `whisper-cpp` (on this computer; the microphone offers to download `whisper-cli`, `ffmpeg` and the model into `DATA_DIR/speech` the first time, or they are taken from the settings below or the `PATH`) or `none` (audio is sent to the agent as a regular attachment) | Local machine configuration | `whisper-cpp` | Yes (on restart) |
| `STT_MODEL` | whisper.cpp model name; the file `ggml-<name>.bin` is read from `DATA_DIR/models`; Settings › Speech and the microphone download it (`base`, `small`, `medium` or `large-v3-turbo`), and the Docker image does on startup | [whisper.cpp models](https://huggingface.co/ggerganov/whisper.cpp) | `small` | Yes |
| `STT_DEVICE` | Where whisper.cpp runs: `auto` uses the best device that works (Metal and Core ML on a Mac, Vulkan or the optional CUDA download elsewhere, else the CPU), `gpu` fails when no GPU works, `cpu` never uses a GPU | Local machine configuration | `auto` | Yes |
| `STT_MODEL_PATH` | Explicit path to a whisper.cpp model file; overrides `STT_MODEL` | Local machine configuration | *(Optional)* | Yes |
| `STT_LANGUAGE` | ISO 639-1 language code of the speech, or `auto` to detect it | Local machine configuration | `auto` | Yes |
| `STT_THREADS` | CPU threads used by the transcription; `0` uses every CPU | Local machine configuration | `0` | Yes |
| `STT_TIMEOUT_MS` | Maximum time (ms) of each transcription step | Local machine configuration | `300000` (5 min) | Yes |
| `STT_WHISPER_BIN` / `STT_FFMPEG_BIN` | Executables used by the `whisper-cpp` provider; empty looks in `DATA_DIR/speech/bin`, then on the `PATH` (the Docker image sets them) | Local machine configuration | *(Optional)* | Yes |
| `PORT` | Port for the NestJS HTTP server | Local machine configuration | `3000` | Yes (on restart) |
| `HOST` | Address the server listens on: `0.0.0.0` (every interface) or `127.0.0.1` (this machine only, with no LAN link in the banner) | Local machine configuration | `0.0.0.0` | Yes (on restart) |
| `ARC_ENV_FILE` | The env file the server reads: unset, the repository root's `.env`; empty, none; a path, that file | Local machine configuration | *(the root `.env`)* | Read-only |
| `ARC_TOOLCHAIN_DIR` | Folder whose `bin/` the server puts first on its `PATH` and on the `PATH` of every process it starts; the desktop app sets it to its bundled Node.js | Local machine configuration | *(unset)* | Read-only |
| `WEB_ENABLED` / `WEB_ACCESS_TOKEN` / `WEB_ALLOWED_ORIGINS` | Web interface settings; see [Web interface](#-web-interface) | Local machine configuration | `true` / *(generated)* / *(same origin only)* | `WEB_ENABLED` and `WEB_ACCESS_TOKEN`: Yes (on restart); `WEB_ALLOWED_ORIGINS`: Yes |
| `WEB_UPLOAD_MAX_MB` / `WEB_MAX_ATTACHMENTS` | Largest attachment (MB, up to `1024`) and attachments per message (up to `100`) of the web interface | Local machine configuration | `10` / `10` | Yes |
| `PUSH_ENABLED` | Push notifications sent to the subscribed devices; see [Push notifications](#-push-notifications) | Local machine configuration | `true` | Yes |
| `REMOTE_ENABLED` / `REMOTE_URL` | Remote access settings; see [Remote access](#️-remote-access) | Local machine configuration | `false` / *(required with remote access)* | Yes |

## 🐳 Docker

Every release is published to Docker Hub as [`douglasjunior/agent-remote-control`](https://hub.docker.com/r/douglasjunior/agent-remote-control) (`linux/amd64` and `linux/arm64`) with the tags `X.Y.Z`, `X.Y`, `X` and `latest` ([build and release](docs/build-and-release.md)). The image runs as the non-root `node` user and ships Git and the GitHub CLI.

**Agent CLIs**

- The image carries no agent CLI. When the container starts, the entrypoint installs the vendor's CLI of each agent listed in `ARC_AGENTS` (comma-separated: `claude`, `codex`, `copilot`, `cursor`, `antigravity`, `opencode`) into `/home/node/.local`: Claude Code with its official installer, Cursor and Antigravity with their install scripts, and Codex, Copilot and OpenCode with `npm install --global`. Each one is the latest version, and nothing pins a version or a checksum: the installer scripts of Claude Code, Cursor and Antigravity run as they are served and the npm packages come from the registry, so the container trusts those vendors and the registry exactly as a manual install does. An already installed CLI is kept; set `ARC_AGENTS_UPDATE=true` to install it again on startup.
- Settings › Agents of the web interface lists the agents, links to the install instructions of the missing ones and has "Check again" for a CLI installed while the container runs.
- By default the installation is lost when the container is recreated. To install each CLI only once, mount a volume at `/home/node/.local` (optional; it also keeps the installed versions fixed until you update them).

**Authentication**

Claude Code, Codex, Cursor and Antigravity keep their login in files, so mounting their configuration directories reuses the login of the host. Mount only the ones for the agents you use:

| Agent | Host path | Container path |
|---|---|---|
| Claude Code | `~/.claude` and `~/.claude.json` | `/home/node/.claude` and `/home/node/.claude.json` |
| OpenAI Codex | `~/.codex` | `/home/node/.codex` |
| GitHub Copilot | `~/.copilot` | `/home/node/.copilot` |
| Cursor | `~/.cursor` | `/home/node/.cursor` |
| Antigravity | `~/.gemini` | `/home/node/.gemini` |
| OpenCode | `~/.config/opencode` and `~/.local/share/opencode` | `/home/node/.config/opencode` and `/home/node/.local/share/opencode` |

GitHub Copilot may keep its login in the system keychain of the host, which the container cannot read. When you log Copilot in from the web interface or `/agent-auth` on a machine without a keychain (the container and WSL, for instance), the login keeps the token in a plain file under `~/.copilot/` (readable only by its owner), because Copilot has nowhere else to store it. Use `COPILOT_GITHUB_TOKEN` instead if you do not want a token on disk. Pass a token instead: `COPILOT_GITHUB_TOKEN` for Copilot and `GH_TOKEN` for the `gh` and `git` of the agents, for example `-e COPILOT_GITHUB_TOKEN="$(gh auth token)"`. The variables are read when the container is created.

The mounted files must be readable and writable by the container user, UID `1000` (`node`) by default. `/app/data` (the database, sessions and settings) and `/app/workspaces` (cloned repositories) hold the state worth keeping.

<details>
<summary><b><code>docker run</code></b></summary>

```bash
docker run -d --name agent-remote-control \
  --restart unless-stopped \
  -e DISCORD_BOT_TOKEN=your-discord-bot-token-here \
  -e DISCORD_GUILD_ID=your-server-id \
  -e ARC_AGENTS=claude,codex,copilot,antigravity \
  -e COPILOT_GITHUB_TOKEN="$(gh auth token)" \
  -e GH_TOKEN="$(gh auth token)" \
  -v arc-agents:/home/node/.local \
  -v arc-data:/app/data \
  -v arc-workspaces:/app/workspaces \
  -v ~/.claude:/home/node/.claude \
  -v ~/.claude.json:/home/node/.claude.json \
  -v ~/.codex:/home/node/.codex \
  -v ~/.copilot:/home/node/.copilot \
  -v ~/.gemini:/home/node/.gemini \
  douglasjunior/agent-remote-control:latest
```

Create `~/.claude.json` beforehand if it does not exist; otherwise Docker creates a directory with that name.

**Web interface in Docker.** The image serves the web app on the same port as the server (`WEB_STATIC_DIR=/app/packages/web/dist`). Publish the port (`-p 3000:3000`), open `http://localhost:3000` and read the access token with `docker logs agent-remote-control`; the published port is protected by that token and by the origin check, but anyone who obtains the token can run agents on the container, so bind it to `127.0.0.1` (`-p 127.0.0.1:3000:3000`) unless a reverse proxy sits in front. Set `WEB_ENABLED=false` to leave the web interface out. Settings that apply on restart are saved in `DATA_DIR`, so mount it as a volume; "Restart now" stops the container with exit code 75, which a restart policy (`--restart unless-stopped` or `on-failure`) starts again with the new values.

**Rootless Docker**

Check with `docker info | grep -i rootless`. The root of the container is your user on the host, so the mounted files only belong to someone the container can read when it runs as root. Add:

```bash
  --user 0:0 \
  -e HOME=/home/node \
  -e IS_SANDBOX=1 \
```

`IS_SANDBOX=1` lets Claude Code run in `bypassPermissions` mode as root.

**Host user other than UID 1000 (regular Docker)**

Files owned by another UID, such as `0600` tokens, are unreadable for `node`. Derive an image whose `node` user has your UID (`id -u`, here `1001`) and run it in place of the original:

```dockerfile
FROM douglasjunior/agent-remote-control:latest
USER root
RUN usermod -u 1001 node && groupmod -g 1001 node \
  && chown -R node:node /app/data /app/workspaces
USER node
```

</details>

<br />

<details>

<summary><b><code>docker-compose.yml</code></b></summary>

```yaml
services:
  agent-remote-control:
    image: douglasjunior/agent-remote-control:latest
    restart: unless-stopped
    # Rootless Docker: run as root, which is your user on the host
    # user: "0:0"
    environment:
      DISCORD_BOT_TOKEN: your-discord-bot-token-here
      DISCORD_GUILD_ID: your-server-id
      ARC_AGENTS: claude,codex,copilot,antigravity
      COPILOT_GITHUB_TOKEN: ${COPILOT_GITHUB_TOKEN}
      GH_TOKEN: ${GH_TOKEN}
      # Rootless Docker only
      # HOME: /home/node
      # IS_SANDBOX: "1"
    volumes:
      # Optional: installs the ARC_AGENTS CLIs only once
      - arc-agents:/home/node/.local
      - arc-data:/app/data
      - arc-workspaces:/app/workspaces
      # Keep only the agents you use
      - ${HOME}/.claude:/home/node/.claude
      - ${HOME}/.claude.json:/home/node/.claude.json
      - ${HOME}/.codex:/home/node/.codex
      - ${HOME}/.copilot:/home/node/.copilot
      - ${HOME}/.cursor:/home/node/.cursor
      - ${HOME}/.gemini:/home/node/.gemini

volumes:
  arc-agents:
  arc-data:
  arc-workspaces:
```

Start it with `export COPILOT_GITHUB_TOKEN="$(gh auth token)" GH_TOKEN="$(gh auth token)"` followed by `docker compose up -d`. The [full-autonomy warning](#-quick-start) applies: the agents run inside the container with the credentials you mount into it.

</details>

## 🔧 Discord Setup

For the Discord bot to authenticate, listen to messages, reply in direct messages (DM) or create threads in servers:

### Step 1: Create the Application
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**.
2. Give your application a name (e.g. `Agent Remote Control`).

### Step 2: Configure the Bot, Get the `DISCORD_BOT_TOKEN` and Enable the Intents
1. In the left sidebar, click **Bot**.
2. **Bot username**: Choose a unique name (if the red error *"username: Too many users have this username"* appears, change it to a unique identifier such as `Jarvis-ARC-Dev` and click *Save Changes*).
3. **Bot token (`DISCORD_BOT_TOKEN`)**:
   - In the **Token** section, click the blue **Reset Token** button.
   - Confirm the action and copy the generated token into the `DISCORD_BOT_TOKEN` variable in `.env`.
4. **Privileged Gateway Intents**:
   - Scroll down to the **Privileged Gateway Intents** section.
   - Enable the following options with the toggle on the right:
     - ✅ **Server Members Intent**: required to identify members and senders.
     - ✅ **Message Content Intent**: **mandatory** for the bot to read the text of the prompts typed by users.
   - Click the green **Save Changes** button at the bottom of the page.

### Step 3: Get the `DISCORD_GUILD_ID` (Optional, for a Server)
1. In the Discord app (desktop or web), open **User Settings** (gear icon next to your profile) > **Advanced** tab.
2. Enable **Developer Mode**.
3. Close the settings.
4. In Discord's left sidebar, **right-click** your server icon and select **Copy Server ID**.
5. Paste the value into `DISCORD_GUILD_ID` in `.env`. *(With the variable set, the `/agent`, `/model`, `/profiles`, `/squad`, `/usage`, `/cancel` and `/language` commands are registered only in this server, taking effect immediately; without it, registration is global.)*

### Step 4: Invite the Bot to the Server
1. In the Developer Portal, go to **OAuth2 > URL Generator**.
2. In the **Scopes** section, select:
   - `bot`
   - `applications.commands`
   *(Important: select only these two scopes so the generated URL does not require a redirect server.)*
3. In the **Bot Permissions** section, select the required permissions:
   - *Send Messages*
   - *Send Messages in Threads*
   - *Create Public Threads*
   - *Create Private Threads*
   - *Read Message History*
   - *View Channels*
   - *Add Reactions*
   - *Embed Links*
   - *Attach Files*
   - *Use Slash Commands*
   > **Permissions Integer:** `380104727616` (or select `Administrator` if it is your personal server).
4. Copy the URL generated at the bottom of the page (**Generated URL** field), paste it into your browser and select your server to authorize the bot.

### Step 5: Talking to the Bot

The Discord bot connects to your development environment. You can talk to it in two ways:

- **In Private (Direct Message / DM)**:
  - After inviting the bot to your server, click the bot's profile in the member list on the right and click **Send Message** (open a private DM).
  - In the private chat, mentioning `@Bot` is optional. Just type your task directly. The bot replies in real time in the DM, keeping the conversation history.
- **In Server Channels**:
  - In any text channel the bot has access to, mention it: `@BotName Create a healthcheck route`.
  - The bot automatically opens an isolated **Thread** for that task, keeping the history organized and streaming progress with anti-rate-limit throttling.
- **Choosing Agent, Model and Effort**:
  - On the first message, a conversation without settings takes the default squad, if one is marked in the web interface, or the settings of the most recently configured conversation. If there is no saved configuration yet, the bot lists the numbered agents whose CLI is on the `PATH` (any of Antigravity, Claude Code, GitHub Copilot, OpenAI Codex, Cursor and OpenCode). Reply with the agent number, then with the model number and, if the model has effort levels, with the effort number. The task you sent runs right after.
  - Type `/agent` to switch agents (followed by choosing its model and effort) and `/model` to change only the model and effort of the current agent. `/agent` and `/model` apply to every profile. Each conversation keeps the session of each agent, so going back to an agent resumes the conversation it already had.
  - Type `/profiles` to configure agent, model and effort per profile (CEO, Product Owner, UX/UI Designer, Tech Lead, Developer, Code Reviewer, QA, Git Ops and IT Support): reply with one or more numbers separated by commas, choose the agent, model and effort, and repeat for other profiles; `0` exits. A profile whose saved agent is not on the `PATH` is listed with `(not installed)`; its turns fail until the agent is installed again or another one is chosen. Changes apply to the next turn or delegation without interrupting work in progress.
  - Type `/squad` to apply a squad saved in the web interface to the conversation: reply with its number, or `0` to close. Every role the squad sets takes its agent, model and effort; `/profiles` still changes any role afterwards.
  - Type `/usage` to see the usage limits of every available agent, one section per agent.
  - Type `/shell <command>` (e.g. `/shell df -h`) to run a command directly on the host, in the workspace directory, without going through the agents. The answer is visible only to you and shows the output and exit code. The command is only available when `SHELL_COMMAND_ENABLED=true`; `/cancel` stops it.
  - Every answer ends with a footer showing the role, agent, model and effort used, for example: `🤖 CEO (claude) · 🧠 Opus 5.5 · ⚡ high`.
- **Messages During a Task**:
  - With Claude Code, a message sent while the agent is working joins the task in progress (steering) and is answered along with it. With Antigravity, which does not support steering, the message waits for the previous task to finish.
- **Turn Cancellation**:
  - Type `/cancel` at any time (in the DM or in the server thread) to immediately abort the running turn or end an agent or model selection in progress.

### Language

- The bot's fixed UI text (menus, prompts for selections, status messages) is in English.
- Agent-generated text shown to you (answers, questions, decisions and delegation results) follows a global language preference stored in `DATA_DIR/preferences.json`.
- On the first conversation with no saved preference, the CEO detects the language you write in and the backend saves it. When the language cannot be detected, English is used.
- Type `/language` to change it: the bot asks for the language and your next message sets it. Any language name works, e.g. `Spanish` or `português`.
- Agents talk to each other in English, regardless of the preference.

## 📘 Using the Bot Day to Day

### What Can the Bot Do?
- **Clone repositories**: Safely clones Git projects into isolated directories under `./workspaces/<repo>`.
- **Explore codebases**: Inspects files, existing architecture, dependencies, scripts and documented rules.
- **Discover and plan before coding**: Turns vague ideas into acceptance criteria and breaks complex tasks into executable steps before any code changes.
- **Implement and refactor**: Writes clean code that adapts to the target project's architecture (Clean Architecture, MVC, microservices, etc.).
- **Ensure quality**: Identifies the target project's test, lint and build tools, runs validations and gets an independent code review before finishing.
- **Git operations**: Creates topic branches, writes standardized commits (Conventional Commits in English), pushes code and opens pull requests.

### Practical Interaction Examples

#### 1. Clone a Repository
Send in the DM or mention in the channel:
```text
Clone the repository https://github.com/user/my-backend.git and analyze the technologies used and the folder structure.
```

#### 2. Plan a Feature (Plan Mode)
For medium- or high-complexity tasks, ask the bot to plan first without changing code:
```text
In the my-backend project, draft a step-by-step plan to create a password reset endpoint that sends an email. List the affected files and the testing strategy, but do not change any files yet.
```

#### 3. Implement an Approved Plan
After reviewing and agreeing with the plan presented by the agent:
```text
The plan is approved. Go ahead and implement the changes and run the project's test suite to make sure everything passes.
```

#### 4. Commit and Push the Changes
To save the work in version control:
```text
Create the feature/password-reset branch in the my-backend project, commit the changes following Conventional Commits in English and push to the remote repository.
```

### How Session Control Works

- **Continuous Session in DM (Direct Message)**:
  - All messages sent in the private conversation with the bot belong to the **same active session**. The agent remembers the repository you are working on, the files already read and previous instructions.
  - To switch focus to another project or start a fresh context, just say: *"Let's work on another project: clone https://..."*.
- **Isolated Sessions per Thread in Servers**:
  - Each **Thread** opened in a server channel represents an **isolated, independent agent session**.
  - **How to open a new session**: Go to the server's main channel and mention the bot with a new request (`@BotName ...`). It automatically creates a new Thread with a clean session, with no interference from previous tasks.

## 🏗️ Architecture

A NestJS application built on **Clean Architecture with Ports & Adapters** and **Use Cases**. Business rules are fully decoupled from technology details (Discord.js, WebSocket and WebRTC, the ACP SDK, the file system and command execution), and the code is structured as autonomous vertical modules in `packages/server/src/modules/`:

- **`agent`** (`packages/server/src/modules/agent`): integration layer with AI agents over ACP. Provides the `IAgentPort` port, the `AbstractAcpAdapter` base adapter, the real-time stream demultiplexer `AgentStreamDemux`, the `AcpAgentPortFactoryAdapter` factory and the concrete adapters `AntigravityAdapter` (Google Antigravity CLI through its native ACP mode `agy acp`), `ClaudeCodeAdapter` (Claude Code CLI through the official ACP adapter `@agentclientprotocol/claude-agent-acp`), `CodexAdapter` (OpenAI Codex CLI through `@agentclientprotocol/codex-acp`), `CopilotAdapter` (GitHub Copilot CLI through its native ACP mode `copilot --acp`) `CursorAdapter` (Cursor CLI through its native ACP mode) and `OpenCodeAdapter` (OpenCode CLI through its native ACP mode `opencode acp`).
- **`orchestrator`** (`packages/server/src/modules/orchestrator`): channel-agnostic orchestration engine. Contains the `ExecuteAgentTurnUseCase` and `CancelAgentTurnUseCase` use cases, session persistence management (`ISessionStorePort`) and reactive event coordination.
- **`agent-definitions`** (`packages/server/src/modules/agent-definitions`): registry and parameterization of agent personas (`AgentRegistryService`): **CEO**, **Product Owner**, **UX/UI Designer**, **Tech Lead**, **Developer**, **Code Reviewer**, **QA**, **Git Ops** and **IT Support**, with the skills each one reads on demand.
- **`workspace`** (`packages/server/src/modules/workspace`): the workspaces root (`IWorkspacePort`), its file search and uploads, and the task folders (`ITaskFoldersPort`): one git worktree per task under the hidden `.worktrees/` folder, prepared with the git-ignored files and the set-up command a project lists in `.arc/project.json`.
- **`web`** (`packages/server/src/modules/web`): primary input adapter of the web interface. Authenticates every connection with the access token, local over WebSocket or remote over WebRTC, and serves the conversations, the board, the skills and the agent login.
- **`remote`** (`packages/server/src/modules/remote`): remote access. Keeps the host's certificate, registers it with the signaling server and answers browsers that prove the access token with a WebRTC data channel handed to the web channel.
- **`way-in`** (`packages/server/src/modules/way-in`): how to reach the web app, announced at startup and on every change: the banner printed straight to the terminal (never to the logs), with a QR code, the link to open and the access token, each explained, or the same values sent to the app that supervises the server.
- **`host-supervisor`** (`packages/server/src/modules/host-supervisor`): the IPC channel to the app that started the server with `child_process.fork`, such as the desktop app.
- **`discord`** (`packages/server/src/modules/discord`): primary input adapter through the Discord Bot (Discord.js). Manages context threads, real-time activity streaming (thoughts and tool calls) and delivery of formatted final answers.

## 🧪 Development

Start the NestJS application in watch mode:

```bash
pnpm dev:server
```

To run the desktop app (an Electron window and tray around the same server, rendering the app of `packages/web-app`), build everything, start the renderer's dev server on port 5174 (hot reloading) and start Electron:

```bash
pnpm dev:desktop
```

The window is a renderer that reaches the server over a WebSocket at an address the app hands it, so the server listens on a free port picked at every start. The View menu has "Toggle React Grab" in development. The first launch asks where to keep your projects. The server runs as a child process with its data in the app's user data folder (`~/.config/ARC`, `~/Library/Application Support/ARC` or `%APPDATA%\ARC`).

To build an installer of the desktop app for this machine (downloads the pinned Node.js, so it needs internet access), see [Build and release](docs/build-and-release.md):

```bash
pnpm package:desktop
```

To build and run the production bundle:

```bash
pnpm build
pnpm start:prod
```

The project targets **100% unit test coverage** of executable production code lines, with end-to-end (e2e) tests for the entry points:

```bash
# All commands run from the repository root and apply to every package in `packages/`
pnpm test        # unit tests
pnpm test:cov    # unit tests with a coverage report
pnpm test:e2e    # end-to-end tests
pnpm ts          # TypeScript static type checking
pnpm lint        # static analysis with ESLint
pnpm format      # formatting and autofix via ESLint
```

## 🤝 Contributing

Contributions are very welcome, from bug reports and ideas to new agents and new channels (Slack, Telegram, WhatsApp…).

1. Read [`AGENTS.md`](AGENTS.md) for the architecture, conventions and mandatory rules, and the [skills catalog](.agents/skills/) for the rules of the module you are touching.
2. Fork the repository and create a topic branch.
3. Make sure `pnpm ts`, `pnpm lint` and `pnpm test` pass.
4. Write commit messages following [Conventional Commits](https://www.conventionalcommits.org/) in English and open a pull request.

Found a bug or have an idea? [Open an issue](https://github.com/douglasjunior/agent-remote-control/issues).

## ⭐ Star History

If Agent Remote Control saves you a trip to the desk, consider giving it a star. It helps other people find the project.

<a href="https://star-history.com/#douglasjunior/agent-remote-control&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date&theme=dark">
    <img alt="Star History Chart" src="https://api.star-history.com/svg?repos=douglasjunior/agent-remote-control&type=Date" width="600">
  </picture>
</a>

## 📄 License

[MIT](LICENSE) © Douglas Nassif Roma Junior

---

## 🌐 Author & More Projects

<p align="center">
  <a href="https://douglasjunior.work">
    <img src="docs/portfolio-banner.svg" alt="Discover more open source projects by Douglas Junior" width="800" />
  </a>
</p>

<p align="center">
  Discover more open-source libraries, creative animation engines, and developer tools at <a href="https://douglasjunior.work"><b>douglasjunior.work</b></a>.
</p>
