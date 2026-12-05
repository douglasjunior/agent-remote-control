# Roadmap

Agent Remote Control grows from a Discord bot for developers into a tool that people who do not program can use to build and run their own projects, in the spirit of app builders such as Lovable, with three differences:

- **Bring your own agent.** The user's own subscriptions (Claude Code, Codex, Copilot, Cursor, Antigravity) do the work, so there is no per-token billing.
- **The code stays with the user.** Projects live on the user's machine.
- **No central server.** Remote access is peer-to-peer. A server only introduces the two peers and, when a direct path is impossible, relays end-to-end encrypted traffic it cannot read.

Each stage ships something usable on its own and fits in a few focused work sessions.

| Stage | Delivers | Status |
|---|---|---|
| [1](#stage-1-monorepo-and-local-web-channel) | Monorepo and local web channel | Done |
| [2](#stage-2-simple-mode) | Simple mode: projects, live preview, versions | In progress |
| [3](#stage-3-peer-to-peer-remote-access) | Peer-to-peer remote access | In progress |
| [4](#stage-4-remote-preview-over-the-datachannel) | Remote preview over the DataChannel | Delivered |
| [5](#stage-5-desktop-app-for-non-developers) | Desktop app for non-developers | Planned |
| [6](#stage-6-publish) | Publish to the web | Future |

Parallel work inside one project is planned on a git worktree per task, beside every stage: [One git worktree per task](task-worktrees.md).

## Stage 1: Monorepo and local web channel

**Status: done.**

Removes the hardest onboarding step for non-developers, creating a Discord bot, by adding a browser interface that talks to the service on `localhost`. The [Stage 1 delivery plans](plans/stage-1/README.md) break it into sessions delivered on the branch `feat/local-app-builder`.

### 1a. Monorepo

The repository is a pnpm workspaces monorepo. TypeScript, ESLint, Rstest, coverage and the conventions in `AGENTS.md` apply to every package, with shared base configs at the root.

```text
agent-remote-control/
├── packages/
│   ├── server/      # The current NestJS application (Discord, orchestrator, agents, workspace)
│   ├── web/         # Browser interface: React + Rsbuild + React Router + shadcn/ui + Tailwind
│   └── protocol/    # Message contract shared by server and web (types and runtime validation)
├── tsconfig.base.json
├── eslint.config.js
├── rstest.config.ts   # Lists each package as an Rstest project
└── package.json     # Workspaces and root scripts (ts, lint, test, build) that run across packages
```

Moving the server is a pure relocation: no behavior change, every test still green. The Dockerfile, the publish workflow, `AGENTS.md`, the README and the skills that reference paths are updated in the same change.

### 1b. Web channel

- **`packages/protocol`** defines the messages exchanged between interface and service: client commands (send message, answer question, cancel, select agent/model/effort) and server events (turn started, activity, tool call, question, final answer, error).
- **`packages/server`** gains a `web` module: an inbound adapter beside `discord`, consuming the same channel-agnostic orchestrator.
- **`packages/web`** shows the conversation list, the chat, live progress and agent questions as buttons.

**Transport port.** The `web` module depends on `IClientTransportPort`, which accepts client connections and exchanges `protocol` messages with them. The first adapter is a WebSocket server (`ws`) on the existing NestJS HTTP port (`PORT`, default `3000`), at `/ws`. Plain `ws` with JSON frames is chosen over Socket.IO because a WebRTC DataChannel carries the same frames, so the Stage 3 adapter implements the same port without touching the module.

**Serving the interface.** The web package is a separate app: the Rsbuild dev server or `rsbuild preview` locally, proxying `/ws` to the server. In production the server itself serves the build from `WEB_STATIC_DIR` (the Docker image does), so the browser sees a single origin. The server prints its access token at startup and the interface asks for it on first use.

## Stage 2: Simple mode

**Status: in progress.** Projects from a template and the local live preview are delivered; versions and human-readable progress are planned.

The experience for people who do not program. Access is local: the browser on the same machine, while the Discord channel keeps working remotely for chat.

- **Projects.** The user creates a *project* from a template instead of pointing at a repository. **Delivered:** the "New project" button of the home screen creates a project from the "Web app" template (Vite, React, React Router, Tailwind CSS and shadcn/ui, in `packages/server/templates/web-app`): the server copies it into `WORKSPACE_DIR/<name>`, starts a repository on `main` with a first commit, runs `pnpm install` and keeps the setup and dev commands of the project for the preview and for the task folders (see the `projects` skill). **Planned:** the other templates ("personal website", "online store", "landing page").
- **Live preview.** **Delivered:** the preview panel beside the chat opens the dev server of a project (the template's command, or the one an agent recorded for any other project) on a free port of `127.0.0.1`, detects when it answers and shows it in an iframe with reload and open in a new tab; a set-up preview is always open, so it starts again by itself after an idle stop (`PREVIEW_IDLE_TIMEOUT_MS`) or a restart of the server, and a failure shows what step failed, the whole log, "Try again" and "Request a fix". It works for the local connection only; the remote connection says that the preview is on this computer ([Local first](hosts-push-and-preview.md#local-first)).
- **Projects the squad creates or clones.** **Delivered:** two agent tools over MCP (`project_create`, which makes a new app from a template with `runSetup: false`, and `project_set_commands`, which records `setupCommand`, `devCommand` with `{port}` on `127.0.0.1`, `buildCommand`, `outputDir` and `workingDir`), also available as `<project_create>` and `<project_set_commands>` tags. GIT_OPS records them after a clone from the manifest and lockfile; DEVELOPER and IT_SUPPORT when they create or change the stack; CEO and GIT_OPS can create projects from a template. The CEO also records the commands when `preview_show` finds none. The preview runs `setupCommand` before starting or building; a project without recorded commands shows "Ask to set up the preview", which writes the request to the CEO in the composer.
- **Versions.** Git runs underneath; the interface shows a timeline such as "Go back to yesterday's version".
- **Human-readable progress.** Activity reads as steps ("Creating the contact page…"). The raw reasoning and tool calls stay available inside a collapsible section for those who want them.
- **Validation.** Two or three people who do not program try this stage before the work on peer-to-peer access starts.

## Stage 3: Peer-to-peer remote access

**Status: in progress.** The signaling server, the WebRTC transport on both ends and the TURN relay work; [Remote access](remote-access.md) describes how they run and deploy.

The user reaches the service running on their machine from any device, with no server in the data path.

### How the connection works

WebRTC, the technology behind browser video calls, connects the two peers:

| Piece | Role | Server |
|---|---|---|
| Signaling | Both peers exchange their connection descriptions (SDP) and candidates to find each other | `packages/p2p-server`, which also serves the hosted web app |
| STUN | Each peer discovers its public address behind the router | Free public servers (Google, Cloudflare) |
| TURN | Fallback relay when a direct path fails (corporate networks, mobile carrier NAT, roughly 10–20% of cases) | coturn, relaying DTLS-encrypted traffic it cannot read, within per-session and total bandwidth limits |

The service keeps a WebSocket open to the signaling server and answers each browser's offer; after the handshake, browser and service talk over a **DataChannel**, encrypted end to end with DTLS. Messages larger than a data channel carries are split into frames.

### Link and trust

At startup the service prints its link:

```text
https://arc-p2p-server.arc.douglasjunior.work/i/<instance id>#fp=<certificate fingerprint>&token=<access token>
```

- The **instance id** derives from the fingerprint of the DTLS certificate the service keeps, and the service registers by signing a challenge with that certificate's key, so only the holder of the key registers that instance on the signaling server.
- The **fingerprint** pins the DTLS certificate the service keeps. The browser refuses an answer announcing another certificate, so neither the signaling server nor anyone else can impersonate the service, which matters because the service executes commands on the user's machine.
- The fingerprint and the **access token** travel in the URL fragment (`#`), which the browser never sends to the server that hosts the page.

### Next steps

- **Push notifications.** Each host sends Web Push with its own keys straight to the push service of the user's browser. Built: the host's VAPID keys and subscription store, pushes for questions, finished turns and agents that stop for a CLI that cannot start, a login, a usage limit or an error, one service worker per host, the web app manifest. Still to do: checking Safari on iOS (a Home Screen web app), Edge, Safari on macOS and Android on real devices.

[Several hosts, push notifications and remote preview](hosts-push-and-preview.md) details them, with the spikes behind them.

## Stage 4: Remote preview over the DataChannel

Shows the project preview of Stage 2 on a remote device. **Delivered:** the preview of a project or of a task folder loads through a connection of its own to the host, bundled by default (the host builds the project and serves its output, gzipped) or with the dev server and hot reload when the user turns on live reload, and shows nothing over the TURN relay. Rebuilding on file changes is not delivered: the Refresh button rebuilds on request. [Remote access](remote-access.md#remote-preview) tells how to set up the preview origin.

The preview runs only while the connection is direct: through the TURN relay a dev preview takes seconds per load and delays the whole conversation, so the web app shows no preview there. It loads on a separate origin, since it runs code the agents wrote next to the access token. [Several hosts, push notifications and remote preview](hosts-push-and-preview.md#3-live-preview) holds the design and the measurements.

### What a DataChannel can carry

A DataChannel behaves like a peer-to-peer WebSocket: bidirectional messages, reliable and ordered by default. Differences that shape the design:

- Large messages must be split into chunks (16–64 KB) and reassembled.
- The sender bounds what it has in flight with a window the receiver acknowledges; `bufferedAmount` alone lets the queues of the connection grow and delays every other channel.
- The preview gets its own connection to the host, with a channel `arc-preview`, so a load never holds the messages of the conversation; each of its frames carries a request id.

### Tunneling the dev server

Serving an `npm run dev` application through the channel is HTTP tunneling:

1. The preview iframe loads from its own origin, a sibling subdomain of the hosted web app, so every request of that origin belongs to the dev server, absolute paths such as `/@vite/client` included.
2. A Service Worker of that origin intercepts every request and hands it to the app page, which forwards it as a frame: method, path, headers, body.
3. The service replays the request against the local dev server and streams the response back in chunks.

### Open problems

- **Hot reload.** Service Workers do not intercept WebSocket connections. A script injected into the preview HTML replaces `window.WebSocket` with a shim that tunnels through the parent page and the DataChannel.
- **Latency and loss.** A Vite dev page issues dozens to hundreds of module requests on first load, about ten round trips deep, and loss on a mobile network slows the data channel far more than TCP. A remote preview mode that serves a gzipped bundled build (`vite build --watch`) cuts that to a handful of requests, trading instant hot reload for a fast first paint.
- **Through the relay.** No preview: the relay carries the conversation alone.

## Stage 5: Desktop app for non-developers

**Status: planned.**

A person who does not program installs ARC like any other app: download, open, sign in to an agent, start a project. There is no terminal, no `.env`, and no Node.js, pnpm or Docker to install. The app is an Electron shell around the same server and the same web app that run in Docker and in development, so the three ways of running ARC share one code path and every fix reaches all of them.

### Decisions

| Question | Decision | Why |
|---|---|---|
| Electron or Tauri | **Electron** | The server is Node.js, and Tauri would run it as a sidecar anyway. Tauri renders with WebKit on macOS and Linux and WebView2 on Windows, while ARC's web app is tested on Chromium. |
| Keep the standalone server | **Yes** | Docker on a VPS or an always-on machine is the way to run ARC unattended. The desktop app is one more way to start the same server. |
| Where the server runs | **A child process of a bundled official Node.js** | [The server process](#the-server-process) |
| Where the window points | **The server's own origin**, `http://127.0.0.1:<port>/` | The window is the web app a browser opens: no preload script, no IPC between page and app. |
| New shared packages | **None** | `protocol`, `web` and `server` are packages already. The desktop package consumes the server's deploy folder and the web app's build. |
| Network exposure | **Loopback by default** | The phone reaches the desktop over remote access, which only makes outbound connections. Listening on the LAN is an opt-in preference. |
| Platforms | **macOS, Windows and Linux from the first release**: macOS arm64 and x64, Windows x64, Linux x64 (AppImage and `deb`) | [Platform support](#platform-support) lists what differs on each one. Linux arm64 and `rpm` come later. |

### The server process

The main process starts the server with `child_process.fork(<resources>/server/dist/main.js, { execPath: <resources>/toolchain/node, stdio: 'pipe', windowsHide: true, detached: process.platform !== 'win32' })`.

Electron's own Node.js is not used for the server:

- **Native modules.** `better-sqlite3` and `node-datachannel` would need a second set of binaries built against Electron's ABI, which Docker and development never exercise.
- **`process.execPath`.** `claude-code.adapter.ts` and `codex.adapter.ts` start their ACP bridges with `process.execPath`. Under Electron that is the Electron binary, which runs scripts only with `ELECTRON_RUN_AS_NODE`.

With the bundled Node.js, the server process runs the same `dist/` with the same native binaries as Docker. The app can then turn off Electron's `runAsNode` fuse (see [Hardening](#hardening)).

**Process tree.** On macOS and Linux, `detached` puts the server and everything it spawns (agent CLIs, setup and dev commands) in a process group, which `process.kill(-pid)` ends as a whole. On Windows, `detached` would open a console window, so the app ends the tree with `taskkill /PID <pid> /T /F`.

**Output.** The server's stdout and stderr go through pipes to the main process. The main process keeps the last 200 lines for the error screen and appends them to `DATA_DIR/logs/server-output.log`, which rotates at 5 MB. Stdout is a pipe there, not a terminal, so the terminal banner stays off and the access token never reaches that file (see [Talking to the server](#talking-to-the-server)).

### Toolchain

The app ships `<resources>/toolchain`, which the server pins at the front of its own `PATH` and of every process it starts:

| Tool | Source | Platforms |
|---|---|---|
| `node`, `npm`, `npx` | Official Node.js archive of the version in `.node-version`, checked against `SHASUMS256.txt` at build time | All |
| `pnpm` | Corepack shims (`corepack enable --install-directory`), `.cmd` files on Windows. The build seeds the Corepack cache with the pnpm of the project templates' `packageManager`, so the first project works offline. At runtime `COREPACK_HOME` points to `<userData>/corepack`, seeded from the shipped cache on first launch. `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` | All |
| `git` | MinGit from Git for Windows, with `core.longpaths=true` in its system config, because task worktrees nest deep paths | Windows |
| `git` | The system's. The first run asks for the Xcode Command Line Tools on macOS, and the AppImage documents `git` as a requirement | macOS, Linux |

**One Node.js version.** `.node-version` at the repository root holds the exact version (`24.x.y`):

- `ci.yml` reads it with `node-version-file`.
- The Dockerfile takes `ARG NODE_VERSION` in `FROM node:${NODE_VERSION}-bookworm-slim`. `publish.yml` passes the file's value, and CI checks that the default `ARG` matches the file.
- The desktop build downloads exactly that version.

### The user's PATH

An app opened from the Finder, the Start menu or a Linux launcher does not inherit the terminal's `PATH`. Agent CLIs installed with Homebrew, in `~/.local/bin` or by a Node.js version manager would not be found from the process `PATH` alone. A CLI installed while the app is open is not on the `PATH` the process received either.

The server owns its `PATH` through **`IUserPathPort`** in the `paths` module, so the fix also serves `pnpm dev` and Docker:

- **`refresh()`** merges the user's current `PATH` in front of the process `PATH`, each folder once. On Windows, folders are compared case-insensitively and without the trailing slash.
  - **macOS and Linux:** it runs `$SHELL -ilc env` and takes the last `PATH=` line, since rc files may print text. It closes stdin, because an interactive rc that reads the terminal would wait forever, and kills with `SIGKILL` after 5 s, because an interactive shell ignores `SIGTERM`.
  - **Windows:** it reads the machine and user `Path` from the registry with PowerShell, printing UTF-8 JSON. `reg query` prints in the console's OEM code page and would corrupt folder names with accents. It expands `%VAR%` with the process, machine and user variables, in Windows' order.
  - A failure or a timeout keeps the current `PATH`, and simultaneous calls share one read.
- **Order.** Every refresh builds the `PATH` as: the pinned folders (`ARC_TOOLCHAIN_DIR/bin`, plus `ARC_TOOLCHAIN_DIR/git/cmd` on Windows), then the user's `PATH`, then the process `PATH`, then, on macOS and Linux, `~/.local/bin` last. The native Claude Code installer and the Cursor and Antigravity scripts install into `~/.local/bin`, and a login shell does not always list it; a CLI the user put earlier on the `PATH` still wins. Each folder appears once.
- **When it runs.** Once on boot, and again when an agent CLI is not found and when "Check again" is pressed in Settings › Agents.

`ARC_TOOLCHAIN_DIR` is an `envOnly` setting, unset outside the desktop app.

### Configuration of the server

The desktop app configures the server with the environment variables the server documents:

| Variable | Desktop value |
|---|---|
| `ARC_ENV_FILE` | Empty: no `.env` is read |
| `DATA_DIR` | `<userData>/data`, the system's folder for app data (`app.getPath('userData')`): `~/Library/Application Support/ARC` on macOS, `%APPDATA%\ARC` on Windows, `~/.config/ARC` on Linux. Not configurable: the person never needs to see it, and "Open the log folder" reaches it |
| `WORKSPACE_DIR` | The projects folder the person chose on the first launch (see [Projects folder](#projects-folder)) |
| `PORT` | The saved port (see below) |
| `HOST` | `127.0.0.1`, or `0.0.0.0` with "Reachable from devices on this Wi-Fi" on |
| `WEB_STATIC_DIR` | `<resources>/web` |
| `ARC_TOOLCHAIN_DIR` | `<resources>/toolchain` |

#### Projects folder

The projects are the person's work, so the first launch asks where to keep them before the server starts:

1. **Ask.** The splash window asks "Where should ARC keep your projects?". It suggests `~/ARC Projects` (`%USERPROFILE%\ARC Projects` on Windows), with "Use this folder" and "Choose another folder…". The second option opens `dialog.showOpenDialog` with `openDirectory` and `createDirectory`.
2. **Check.** The app checks the chosen folder and names any problem in plain words, with another choice offered:
   - It must be writable, and it is created when missing.
   - It cannot be inside the app's own folders (`<resources>`, `<userData>`) or a system folder (the root, `/Applications`, `C:\Windows`, `C:\Program Files`).
   - A cloud-synced folder (iCloud Drive with Desktop and Documents, OneDrive, Dropbox, Google Drive) gets a warning but can still be used. Syncing `node_modules` and git worktrees is slow and can corrupt them.
   - On Windows, a path longer than 60 characters gets a warning, because task worktrees nest deep under it.
3. **Save.** The folder is stored in `preferences.ts`, and the server starts with it as `WORKSPACE_DIR`.

**Changing the folder.** The tray's "Projects folder" submenu has "Open" and "Change…".
- "Change…" runs the same checks, then restarts the server with the new folder.
- Projects are not moved. The old folder stays on disk, and the app says so, with "Open the old folder".
- A conversation whose project is outside the new folder shows the project as missing, as it does for a deleted folder.

**A folder that disappears.** If the saved folder is missing at launch (an external drive not plugged in, a folder renamed), the splash window says so before starting the server, with "Try again" and "Choose another folder…". The server never starts on a missing workspace and never creates an empty one in its place.

**Docker and `pnpm dev`.** These keep `WORKSPACE_DIR` from the environment, with no question.

Server side:

- **`ARC_ENV_FILE`.** `app.module.ts` and `migrate-legacy.ts` pass `ARC_ENV_FILE` to `loadEnvironment`.
  - Unset: the repository root's `.env`, which development and Docker keep using.
  - Empty: no file.
  - A path: that file.
- **`HOST`.** A boot-only value of `ServerEnvironmentService` (default `0.0.0.0`), passed to `app.listen`. The way-in shows the LAN URL only when the server is not bound to loopback.
- **Absolute paths.** `DATA_DIR` and `WORKSPACE_DIR` are absolute, so `resolveFromRepositoryRoot` returns them unchanged. No path depends on where `dist/` sits inside the app.
- **Other settings.** Everything else is changed from Settings in the web app.

**A stable port.** The web app keeps its hosts, preferences and access token in `localStorage`, which belongs to the origin, so the port stays the same between launches.

- The first launch saves 4317, or the first free port after it. The default avoids 3000, which the user's own dev servers often take.
- When another program holds the saved port, the app saves a free one and tells the person on the splash screen.

The WebSocket origin check accepts `http://127.0.0.1:<port>` because it matches the request's `Host`. The verification covers it.

### Every setting from the interface

The person running the desktop app never edits a `.env`, so every variable the server reads can be set from Settings in the web app. That includes the ones that only an environment variable sets today. Docker and `pnpm dev` get the same screens, and their environment variables keep working under the same precedence: saved value, then environment variable, then default.

**Three kinds of variables:**

| Kind | Variables | Where they are set |
|---|---|---|
| **Live** | Most of the catalog | Settings, applied at once (as `apply: 'live'` settings are) |
| **On restart** | `PORT`, `HOST`, `WORKSPACE_DIR`, `WEB_ENABLED`, `WEB_ALLOWED_ORIGINS`, `STT_PROVIDER`, the agent CLI variables and every other value read once at boot | Settings, saved in the database and applied on the next start |
| **Before the database** | `DATA_DIR`, and what the desktop app sets for its own layout (`ARC_ENV_FILE`, `ARC_TOOLCHAIN_DIR`, `WEB_STATIC_DIR`) | The environment only. Settings shows them read-only, since the database lives in `DATA_DIR` |

**Server.**

- **The catalog is the only reader.** Every variable the server reads gets an entry in `SETTINGS_CATALOG`: key, zod schema, default, group, `apply` and a description shown in the interface. That includes the ones read directly from `process.env` today:
  - `PORT`, `WORKSPACE_DIR`, `WEB_ENABLED`, `WEB_STATIC_DIR` and `WEB_ACCESS_TOKEN`;
  - `AGENT_MCP_ENABLED` and `AGENT_CLI_CREDENTIAL_STORE`;
  - `CODEX_PATH` and `CODEX_CONFIG` (`CLAUDE_CODE_EXECUTABLE` is not a setting: the Claude Code adapter always sets it, see [Running the user's CLI](#running-the-users-cli));
  - `COPILOT_ALLOW_ALL`, `CURSOR_API_ENDPOINT` and `CURSOR_AUTH_TOKEN`.
- **Lint.** An ESLint rule bans `process.env` outside the settings and paths modules. The environment builder of the child processes (`ChildEnvironmentService`) reads `process.env` once, for the variables it passes on, and nothing else does.
- **`envOnly`** keeps a single meaning: "before the database". It applies only to the variables of the third row. `REMOTE_URL`, `SHELL_COMMAND_ENABLED`, `STT_WHISPER_BIN` and `STT_FFMPEG_BIN` become editable settings.
- **Boot-time reads.** `ServerEnvironmentService` and `WorkspaceDirectoryService` read through `IRuntimeSettingsPort`. `main.ts` opens the settings store before `app.listen`, so a saved `PORT` or `HOST` decides where the server listens.
- **Secrets.** `kind: 'secret'` covers the Discord token, `WEB_ACCESS_TOKEN` and `CURSOR_AUTH_TOKEN`. Settings never sends their value back: it shows whether they are set, with "Replace" and "Clear".
- **Validation.** It happens on the server with the catalog's schema before saving.
  - `WORKSPACE_DIR` runs the checks of [Projects folder](#projects-folder).
  - `PORT` checks that the port is free.
  - `HOST` accepts `127.0.0.1` or `0.0.0.0`.
  - A value that would lock the person out is refused with the reason. Examples are `WEB_ENABLED=false` while the only way in is the web app, or a `WEB_ALLOWED_ORIGINS` that excludes the current origin.

**Applying a setting on restart.**

- **Under the desktop app.** Saving one sends `restart` to the app, which shuts the server down and starts it again with the splash window in between. A changed `PORT` reloads the window on the new origin with `/#token=`, so the person stays signed in.
- **Docker and `pnpm dev`.** Settings marks the value "Applies after a restart". In Docker the "Restart now" button exits the process, and the container's restart policy starts it again. Under `pnpm dev`, the watch restarts it.

**The web app.** Settings lists every catalog entry in its group (General, Agents, Squads, Skills, Discord, Speech, Remote access, Network, Advanced):
- Each entry shows its description, its current value and where that value comes from (saved, environment, default), with "Reset to default".
- "On restart" entries carry a badge.
- Read-only entries show their value and say why they cannot change.
- Advanced is closed by default, so a person who does not program sees only what they need.

**Desktop app.** It keeps in `preferences.ts` only what it needs before the server runs:
- the window state;
- start at login;
- pre-releases;
- the first-launch choices, passed as environment variables on every start: the projects folder (`WORKSPACE_DIR`) and the first free port (`PORT`).

A value saved in Settings wins over them, by the usual precedence. The tray's "Change…" for the projects folder opens the native folder dialog and sends the choice as a `setting` message, so the tray and Settings write the same value.

### Talking to the server

`fork` opens an IPC channel. The **`host-supervisor`** module of the server owns it, so no other module touches `process.send`:

- **`ISupervisorPort`**, with `ProcessIpcSupervisorAdapter` when `process.send` exists and a no-op adapter otherwise.
- **Messages** are defined by a zod schema in `packages/protocol/src/supervisor-message.ts`, and both ends parse them.

| Direction | Message | When |
|---|---|---|
| Server → app | `ready { port, token, wayIn }` | The server listens. `port` is the one it listens on, which a saved `PORT` setting decides |
| Server → app | `portInUse { port }` | Listening failed with `EADDRINUSE` |
| Server → app | `restart` | A setting applied on restart was saved |
| Server → app | `wayIn { lanUrl?, remoteLink? }` | The remote link or the LAN address changes |
| Server → app | `notify { title, body, conversationId }` | A question opens, a turn ends, an agent stops |
| App → server | `shutdown` | Quit, update, restart |
| App → server | `setting { key, value }` | The tray changed the projects folder, or the splash window chose a free port |

The token travels over IPC only, never on a command line that `ps` would show.

**The way in.** The **`way-in`** module replaces `startup-banner`:

- **`WayInService`** computes the remote link, the LAN URL (when not on loopback) and the token. It announces them to every registered **`IWayInPresenterPort`**: once ready, then on every change, never the same value twice.
- **Terminal presenter.** It is the current banner (QR code, colors, `ITerminalPort`), registered unless an app supervises the server, so `docker logs` keeps showing it.
- **Supervisor presenter.** It sends `ready` and `wayIn`, registered when `process.send` exists.
- **Logs.** The token and the link never reach the log files.

**Shutdown.** On `shutdown`, the server runs `app.close()`, so the Nest shutdown hooks stop previews and agent processes, then exits with code 0. Windows cannot send a child process a signal it can handle, so every system shuts down with this message.

**Native notifications.**
- **Why.** Electron has no push service, so the web app inside the window cannot subscribe to Web Push. The person still needs to know that a question waits while the window is hidden.
- **Server.** `IPushNotifierPort` is a composite of the Web Push sender and a supervisor notifier. The supervisor notifier sends `notify` whatever the push subscriptions.
- **App.** The main process shows the native notification unless the window is focused on that conversation. A click opens it.
- **"Notify me on this device".** The window's user agent carries `ARCDesktop/<version>` (`app.userAgentFallback`), and the web app hides the option when it sees that marker. A phone opening the same server keeps the option.

### The desktop package

```text
packages/desktop/
├── src/
│   ├── main.ts                       # wiring only (excluded from coverage like the web app's main.tsx)
│   ├── bootstrap.ts                  # order of startup; fatal errors go to the reporter
│   ├── fatal-error-reporter.ts       # log, dialog.showErrorBox, app.exit(1)
│   ├── projects-folder.ts            # suggested folder, checks, change, missing folder
│   ├── server/
│   │   ├── server-supervisor.ts      # fork, ready, exit, restart with backoff, shutdown, tree kill
│   │   ├── server-output.ts          # last lines in memory, server-output.log with rotation
│   │   └── port-picker.ts            # saved port, free-port fallback
│   ├── windows/
│   │   ├── main-window.ts            # BrowserWindow on the server origin, /#token= on every load, window state
│   │   ├── splash-window.ts          # projects folder on first launch, starting, missing folder, error with "Try again" and "Open the log folder"
│   │   ├── navigation-guard.ts       # will-navigate, will-redirect, setWindowOpenHandler
│   │   └── splash/                   # the splash page (static HTML, CSS and script) and its preload
│   ├── update/
│   │   ├── app-update.port.ts        # IAppUpdatePort: check, download, install, moveToApplications
│   │   ├── app-update.factory.ts     # chooses the adapter for the installation
│   │   ├── electron-updater-app-update.adapter.ts
│   │   ├── unsupported-app-update.adapter.ts
│   │   └── app-update.workflow.ts    # states, periodic check, check on resume from sleep
│   ├── shutdown.ts                   # before-quit: once, under a deadline
│   ├── tray.ts                       # Open ARC, Open on another device, Projects folder, Start at login, Quit
│   ├── notifications.ts              # notify message → Notification, click → conversation
│   ├── single-instance.ts            # a second launch focuses the running window
│   └── preferences.ts                # port, projects folder, LAN access, start at login, pre-releases (JSON in userData)
├── scripts/
│   ├── fetch-toolchain.mjs           # Node.js (and MinGit on Windows) of the target, checksums, Corepack seed
│   ├── stage-resources.mjs           # server deploy folder and web build into build/resources
│   └── sign-dev-electron.mjs         # postinstall: ad-hoc signature of the dev Electron.app on macOS
├── electron-builder.yml
└── package.json
```

- **Build.** The main process is TypeScript compiled to ES modules by the repository's `typescript` (TS 6), like `protocol`. The main window has no renderer of its own: it shows the web app. The splash window is a static page in `src/windows/splash/`. Its preload exposes only the splash actions through `contextBridge`: choose the projects folder, try again, and open the log folder.
- **Tests.** Every file except `main.ts` takes its Electron, `child_process` and file system dependencies through its constructor, and Rstest covers it at 100% like the other packages.
- **Data of development and of the installed app.** `main.ts` calls `app.setPath('userData', …)` before anything reads it and before `requestSingleInstanceLock()`: `<appData>/ARC` when `app.isPackaged`, `<appData>/ARC Dev` otherwise. `pnpm dev:desktop` then never touches the person's conversations, never shares the `DATA_DIR`, the preferences or the token of the installed app, and runs while the installed app is open, since the single-instance lock lives in `userData`.
- **Development.** `pnpm dev:desktop` builds the server and the web app, then runs Electron against them with the system Node.js as the toolchain. `sign-dev-electron.mjs` re-signs the downloaded `Electron.app` ad hoc. macOS refuses notifications from a bundle whose `Info.plist` is not sealed.

#### Window and lifecycle

- **Security.** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, no preload script. The navigation guard keeps the window on the server origin, on `will-navigate` and `will-redirect`. `setWindowOpenHandler` sends every other URL to `shell.openExternal`, such as the preview's "open in a new tab", agent login pages and documentation.
- **Signing in.** Every load of the window goes to `http://127.0.0.1:<port>/#token=<token>`, with the token from `ready`. The web app stores the token and clears the hash, so a new origin or a cleared profile signs in again by itself.
- **Closing and quitting.**
  - Closing the window keeps the server running, and the app stays in the tray (menu bar on macOS). `window-all-closed` does not quit.
  - `before-quit` is handled once: it prevents the quit, sends `shutdown`, waits up to 10 s, ends the process tree, then calls `app.exit()`. A second `before-quit` during the wait only prevents the quit again.
- **Crashes.**
  - A crash of the server restarts it after 1 s, 5 s and 30 s.
  - After the third failure, the splash screen shows the last output lines, "Try again" and "Open the log folder".
  - A fatal error of the main process is logged, shown in a dialog, and ends the app.
- **Start at login.** `app.setLoginItemSettings`, off by default. The splash screen of the first launch offers it once, and the tray keeps the switch.
- **Open on another device.** The tray item loads `/?share=1` in the window. The web app opens its share dialog on that query, so the QR code is drawn by the same component.

#### Hardening

`electronFuses` in `electron-builder.yml`:
- `runAsNode: false`
- `enableNodeOptionsEnvironmentVariable: false`
- `enableNodeCliInspectArguments: false`
- `enableEmbeddedAsarIntegrityValidation: true`
- `onlyLoadAppFromAsar: true`

The Electron binary then runs only the app. Everything Node.js runs comes from the toolchain and from `extraResources`, outside the asar archive.

### Platform support

Every delivery runs on the three systems, and CI runs the desktop package's tests on `macos-15`, `windows-latest` and `ubuntu-latest`. What differs:

| Concern | macOS | Windows | Linux |
|---|---|---|---|
| Installer | `dmg`, drag to Applications | NSIS, per user, no admin rights | AppImage, no install |
| Update | `zip` through Squirrel.Mac, signed app inside Applications | NSIS through electron-updater | Replaces the AppImage |
| `git` | Xcode Command Line Tools, offered by the first run | MinGit in the toolchain | System package, checked by the first run |
| `PATH` | Login shell | Registry, through PowerShell | Login shell |
| Ending the server | Process group | `taskkill /T` | Process group |
| Tray | Menu bar icon (template image, light and dark) | Notification area icon | AppIndicator. GNOME shows it only with the AppIndicator extension. Without it, a second launch of the app shows the window again, and the first close of the window says, in a notification, that ARC keeps running |
| Start at login | `app.setLoginItemSettings` | `app.setLoginItemSettings` | An XDG autostart file in `~/.config/autostart/arc.desktop`, which Electron does not write on Linux |
| Notifications | Notification Center, after the system asks once | Toast, which needs `app.setAppUserModelId('work.douglasjunior.arc')` | libnotify |
| Paths | `~/Library/Application Support/ARC` | `%APPDATA%\ARC`, long paths on in MinGit | `~/.config/ARC` |
| Speech to text | The macOS build of whisper.cpp: Metal and Core ML (Neural Engine) on Apple Silicon, Accelerate on Intel | Vulkan on any GPU, CUDA on NVIDIA as an optional download, the best CPU variant otherwise | Vulkan on any GPU, CUDA on NVIDIA as an optional download, the best CPU variant otherwise |

### Agents and first run

The app installs no agent CLI and its package carries none. The person installs each agent with its vendor's instructions, and the server runs the CLI it finds on the machine, never a binary that an npm dependency of the server brings along. The ACP bridges `@agentclientprotocol/claude-agent-acp` and `@agentclientprotocol/codex-acp` stay server dependencies, but each one pulls in an agent CLI of its own (`@anthropic-ai/claude-agent-sdk` and `@openai/codex` carry a native binary per platform, about 580 MB together) and falls back to it when it is not told which CLI to run. The server always tells it, and the desktop package drops those binaries.

#### Tasks of delivery 5.4

The branch holds an agent installer (`AGENT_TOOLS_DIR`, `agents.install`). Delivery 5.4 deletes it and builds detection:

- **Delete in the server:** `agent/ports/agent-installer.port.ts`, `agent/adapters/node-agent-installer.adapter.ts`, `agent/use-cases/install-agent.use-case.ts`, `agent/use-cases/install-listed-agents.use-case.ts`, `agent/testing/stub-agent-installer.ts` and their specs; `src/install-agents.ts` and its entry in `eslint.config.js`; `paths/services/agent-tools-directory.service.ts`, its provider and export in `paths.module.ts` and its use in the `UserPathService` constructor and `pinned()`; `AGENT_TOOLS_DIR` in `settings-catalog.constant.ts` and its spec.
- **Delete in the protocol and the web:** the `agents.install` command and event, `AGENT_TOOLS_DIR` in `packages/protocol/src/settings.ts` and in `packages/web/src/components/server-settings/setting-texts.ts`, the install half of `web/services/web-agent-install.service.ts`.
- **Replace:** `packages/protocol/src/agent-install.ts` with `agent-availability.ts`; the `agents.installs` command and event with `agents.availability` (in `client-command.ts`, `server-event.ts` and the `case` of `packages/web/src/conversations/conversations-reducer.ts`); `ListAgentInstallsUseCase` with `ListAgentAvailabilityUseCase`; `WebAgentInstallService` with `WebAgentAvailabilityService`.
- **Docker:** remove `AGENT_TOOLS_DIR` from the `Dockerfile`. `docker-entrypoint.sh` installs, for each agent of `ARC_AGENTS`, the vendor's CLI into `~/.local` with a shell recipe, kept unless `ARC_AGENTS_UPDATE=true`: `claude` with the official installer (`curl -fsSL https://claude.ai/install.sh | bash`), `codex` with `npm install --global --prefix "$HOME/.local" @openai/codex`, `copilot` and `opencode` with the same npm command (`@github/copilot`, `opencode-ai`), `cursor` and `antigravity` with their scripts. The image links no binary from the server's dependencies, and `codex` is one of the values of `ARC_AGENTS`.
- **Docs and skills:** `AGENTS.md` (the `paths/` line), the README's Docker section, the skills `agent-port` (its description and installer section), `web-channel`, `web-app`, `settings` and `host-supervisor`.

#### Detection

An agent is installed when its CLI **resolves**, by the same rule that runs it (see [Running the user's CLI](#running-the-users-cli)). Settings can never show "Installed" for a CLI that cannot start.

- **`IAgentCliResolverPort`** (agent module), with `resolve(agentId): string | null`. Its adapter applies the Claude Code rule for `claude` and `resolveInPath` over the provider's binaries for every other agent. It is synchronous, with synchronous file reads of a few bytes, so `IAgentPortFactory` and its many callers (`defaultAgentId`, `cli-agent-auth.adapter.ts`, and the orchestrator's turn, round, profile, capability and quota code) keep their signatures.
- **`AcpAgentPortFactoryAdapter`.** `listAvailableAgents()` and `isAgentAvailable()` go through the resolver in place of `isInPath`, and each adapter receives it to find its CLI.
- **`ListAgentAvailabilityUseCase`.** With `refresh`, it awaits `IUserPathPort.refresh()` first. It returns, for every agent of `listAgents()`, `{ agentId, displayName, installed, instructionsUrl }`.
- **`AGENT_INSTALL_INSTRUCTIONS`** in `agent/constants/agent-install-instructions.constant.ts`: the URL of each vendor's official install page, keyed by `agentId`. Check each URL when writing it.
- **Protocol.** `agentAvailabilitySchema` in `agent-availability.ts`. The client command is `{ type: 'agents.availability', refresh?: boolean }`, and the server answers the connection that asked with `{ type: 'agents.availability', agents }`.

#### Running the user's CLI

Every adapter gets its CLI from the resolver before it spawns anything. Without one, `spawnAgentProcess()` throws **`AgentCliMissingError`** (`ports/agent.port.ts`) with the agent's name: "Claude Code is not installed on this computer. Install it, then press Check again in Settings › Agents." `connect()` passes it on unchanged, without the prefix of a transport error, because the agent never ran. It reaches the person the way any agent that cannot start does: the error in the conversation and the push notification. 
**Shims on Windows.** npm, pnpm and yarn install a CLI on Windows as a `.cmd` shim, and Node.js refuses to spawn a `.cmd` or `.bat` without a shell (CVE-2024-27980). `NodeProcessRunnerAdapter` (`spawn` and `run`) therefore spawns through `cross-spawn`, a new server dependency, on Windows. It quotes the arguments for `cmd.exe` and covers every spawn of a CLI: the Copilot, OpenCode, Cursor and Antigravity adapters, `claude -p /usage` in the Claude Code quota, the Codex usage probe (`codex app-server`), and the login and probe spawns of `cli-agent-auth.adapter.ts`.

**Claude Code** passes the path in `CLAUDE_CODE_EXECUTABLE`, which the Claude Agent SDK inside the bridge runs itself. The SDK runs a `.js`, `.mjs`, `.ts`, `.tsx` or `.jsx` path with `node` and spawns any other path directly, without a shell, so `cross-spawn` does not help there. The adapter first drops a `CLAUDE_CODE_EXECUTABLE` inherited from the server's environment, because a Claude Code session that started the server exports its own. The resolver finds the path in this order:

1. `IFileSystemPort.resolveInPath('claude')`. Nothing found: not installed.
2. **A `.exe`** (Windows) counts only when its first two bytes are `MZ`, read with a new synchronous `IFileSystemPort.readFileStart(path, bytes)`. The npm package ships `bin/claude.exe` as a text placeholder that its postinstall script replaces, so with scripts blocked the file exists and cannot run.
3. **A `.cmd` or `.bat`** (Windows) is a shim, replaced by its target:
   - The resolver reads it with a new synchronous `IFileSystemPort.readTextSync(path)` and takes the last quoted path that starts at the shim's folder, `"%dp0%\..."` (npm, pnpm) or `"%~dp0\..."` (yarn), resolved against the shim's folder.
   - A target that is itself a `.cmd` is followed the same way, up to three levels: yarn's global shim calls the one in `node_modules/.bin`.
   - The final target counts when it exists (`isReadableFile`) and is either a `.exe` that passes step 2 (the native `claude.exe` of recent releases) or a `.js` file (`cli.js` of older releases, which the SDK runs with `node`).
   - Anything else, such as a shim with no recognizable target or a target that does not exist, is not installed, and the error asks to reinstall Claude Code.
4. **Any other path** (macOS, Linux, the native installer's link) is used as it is.

**Codex** passes the path in `CODEX_PATH`: the `CODEX_PATH` environment variable when set (a catalog entry from 5.11), else `resolveInPath('codex')`. On Windows the bridge spawns it through its own copy of `cross-spawn`, so an npm `.cmd` shim works as it is.

#### The package

`stage-resources.mjs` (delivery 5.8) runs after `pnpm deploy` (see [Packaging](#packaging)):

- It deletes `node_modules/@anthropic-ai/claude-agent-sdk-*` and `node_modules/@openai/codex-*`, the platform packages. It keeps `@anthropic-ai/claude-agent-sdk`, which the Claude bridge imports, and `@openai/codex`, a small launcher with no binary that the Codex bridge only resolves when `CODEX_PATH` is unset.
- A guard then walks the staged server and fails the build if any folder matches those two patterns, so a new release of a bridge cannot slip a CLI back in.
- It prints the size of the staged server, so a jump shows up in the build log.

`pnpm dev` and Docker install the dependencies in full. They still run only the CLI that resolves on the `PATH`.

#### Settings › Agents

The web has no availability view yet: `server-settings-section.tsx` renders only `<AgentLogins />` for the agents section. Delivery 5.4 adds an `AgentAvailability` component and a `useAgentAvailability` hook in `packages/web`:

- One row per agent: its name and "Installed" or "Not installed".
- A missing agent has "How to install", which opens `instructionsUrl` in the person's browser (in the desktop app, the navigation guard sends every external link there), and "Check again", which sends `agents.availability` with `refresh: true`.
- An installed agent shows the sign-in of `<AgentLogins />` in its row.
- The hook asks for the list when the section opens and on "Check again". The first-run wizard uses the same component.

#### Tests of delivery 5.4

- **Claude resolution:** a `.exe` with and without `MZ`, npm, pnpm and yarn shims (`%dp0%` and `%~dp0`), a shim that points to a `.cmd`, the three-level limit, a missing target, a `.js` target, a plain path, an inherited `CLAUDE_CODE_EXECUTABLE`, nothing on the `PATH`.
- **Codex:** the variable first, the `PATH` second, nothing found.
- **Process runner:** a `.cmd` path with spaces and quotes in its arguments on Windows, a plain spawn elsewhere.
- **Detection:** `refresh` reads the `PATH` before listing; a placeholder `claude.exe` is "Not installed"; the instructions URL of each agent.
- **`IUserPathPort`:** the order, with `~/.local/bin` last and never twice.

**First run.** A short wizard in the web app, shown while no agent is signed in. It also helps people who run Docker:

1. **Requirements.** The server checks `git` and, on macOS, offers to install the Xcode Command Line Tools. It names what is missing in plain words.
2. **Agent.** It lists the agents found, links to the install instructions of the missing ones, offers "Check again", and signs in to one.
3. **Phone.** It turns on remote access and shows the QR code.
4. **First project.** The "New project" dialog.

### Speech to text

The server transcribes voice messages with whisper.cpp (`whisper-cli`), and ffmpeg converts the audio first. The Docker image builds both and downloads a model on boot. A desktop install, or a server run with `pnpm dev`, has neither. The setup is therefore part of the server and runs the first time someone uses the microphone, from any device and over any connection.

**What is installed**, in `DATA_DIR/speech/`:

| Part | Source | Size |
|---|---|---|
| `whisper-cli` and its backends | Built by ARC's `speech-tools.yml` workflow from a pinned whisper.cpp tag, per platform and architecture. See [whisper.cpp on macOS](#whispercpp-on-macos) and [GPU on Windows and Linux](#gpu-on-windows-and-linux) | A few MB; the optional CUDA backend is several hundred MB |
| `ffmpeg` | Built by the same workflow from a pinned FFmpeg release, LGPL, with only what voice messages need: the WebM, Ogg, MP4 and WAV demuxers, the Opus, Vorbis, AAC, MP3 and PCM decoders, the PCM encoder and the resampler | A few MB |
| Model | `ggml-<STT_MODEL>.bin` from the whisper.cpp model repository on Hugging Face, into `DATA_DIR/models/`, the folder Docker uses | 466 MB for `small` |
| Core ML encoder (Apple Silicon only) | `ggml-<STT_MODEL>-encoder.mlmodelc.zip` from the same repository, unpacked beside the model, where `whisper-cli` looks for it | A few hundred MB for `small` |

- **Publishing.** `speech-tools.yml` runs on a change of the pinned versions. It uploads `speech-tools-<os>-<arch>.tar.gz` (`.zip` on Windows) to a GitHub release tagged `speech-tools-<version>`.
- **Checksums.** The server holds, in a constant of the speech-to-text module, the archive URL and the SHA-256 of every platform and of every model it offers. Nothing is unpacked or used before its checksum matches.
- **Signing.** The macOS binaries are signed and notarized by the workflow when the certificate exists. Files downloaded by the server get no quarantine attribute.

**The server.**

- **`ISpeechSetupPort`** (speech-to-text module) reports the state: `ready`, `missing` (with the parts and the download size), `installing` (with the part and the progress) or `failed` (with the reason). It also installs and removes.
- **`InstallSpeechToolsUseCase`** runs the setup:
  - It checks the free disk space first.
  - It downloads to `.part` files and resumes them with `Range`.
  - It verifies the checksum, unpacks into a temporary folder, and renames that folder into place, so a half-done setup is never used.
  - On Windows it stops before unpacking if a running `whisper-cli.exe` would lock the files.
  - Setups started from several devices share one run.
- **Binary resolution.** `WhisperCppAdapter` resolves its binaries in this order:
  1. `STT_WHISPER_BIN` and `STT_FFMPEG_BIN`, when set. Their default is empty, and the Docker image sets them.
  2. `DATA_DIR/speech/bin`.
  3. The `PATH`.
- **`isEnabled()`.** It is true only in the `ready` state.
- **Docker.** The model download moves from the entrypoint to the same use case, run by `node dist/install-speech.js` from the entrypoint when `STT_PROVIDER` is `whisper-cpp`.

**Protocol.**
- The `speech.status` event carries the state, and every connection receives it after `auth.ok` and on each change.
- `speech.install`, `speech.cancel` and `speech.remove` are the commands.

**The web app.**

1. **Microphone in the `missing` state.** Pressing the microphone opens a dialog instead of recording: "To understand your voice, ARC downloads speech recognition to this computer once (about 480 MB). Install now?". The options are "Install" and "Not now".
   - "Not now" records anyway, and the audio goes to the agent as an attachment, which is what happens without speech recognition.
   - The dialog says "this computer" even on a phone over remote access, since the host downloads it.
2. **During the setup.** The dialog shows the part being installed and a progress bar. It can be closed and the setup continues: the microphone button shows a ring with the progress, and "Cancel" stops it.
3. **When it is ready.** The dialog closes and recording starts, so the first voice message is not lost to a second tap.
4. **On failure.** It says what failed in plain words (no disk space, no connection, a file that did not match) and offers "Try again".
5. **Settings › Speech.** It shows the same state, with "Install", "Remove" and the model (`base`, `small`, `medium`, with their sizes and a recommendation). Changing the model downloads the new one.

#### GPU on Windows and Linux

On Windows and Linux, whisper.cpp is built with **dynamically loaded backends** (`GGML_BACKEND_DL=ON`). `whisper-cli` and the `ggml` core are one set of files, and each backend is a separate library that ggml loads at runtime when the machine can use it:

| Backend | Build | Runs on | Shipped |
|---|---|---|---|
| CPU | `GGML_CPU_ALL_VARIANTS=ON`: one library per instruction set (SSE4.2, AVX, AVX2, AVX-512 on x64), and ggml loads the best one the CPU supports | Every machine | Always |
| Vulkan | `GGML_VULKAN=ON` | NVIDIA, AMD and Intel GPUs, integrated ones included, with the GPU driver's Vulkan support (always on Windows; `libvulkan1` and the Mesa or vendor driver on Linux) | Always, a few MB |
| CUDA | `GGML_CUDA=ON`, with the CUDA runtime and cuBLAS libraries beside it | NVIDIA GPUs with a recent driver | An optional download, offered only when an NVIDIA GPU is found |

- **The CPU fallback is always there.** A machine without a GPU, or without Vulkan, transcribes on the best CPU variant. This also removes the AVX2 loss of a single `GGML_NATIVE=OFF` build.
- **Detection.** When the setup ends, and again after a driver change, the server runs the warm-up transcription and reads which device whisper.cpp chose from its output. The result goes in the `speech.status` event: `cpu`, `vulkan` with the device name, `cuda` with the device name, `metal`, or `coreml`.
  - A GPU run that fails or crashes is retried on the CPU (`-ng`), and the server records that GPU as unusable until the next driver change. A broken driver never leaves the person without transcription.
- **CUDA as a second step.** When the device list shows an NVIDIA GPU, Settings › Speech offers "Use the NVIDIA GPU (download about 600 MB)". The archive `speech-tools-cuda-<os>-x64` installs beside the other backends, with its own checksum, and ggml prefers CUDA over Vulkan on that GPU.
- **`STT_DEVICE`** is a live setting: `auto` (default: CUDA, then Vulkan, then CPU, or Metal and Core ML on the Mac), `gpu` (fails visibly when no GPU works) or `cpu`.
- **Model recommendation.** Settings › Speech recommends a model by the device in use: `small` on a CPU, `large-v3-turbo` on a GPU with at least 4 GB of memory and on Apple Silicon. The model is still the person's choice, and changing it downloads the new one.
- **Docker** keeps the CPU build. A GPU image needs the NVIDIA Container Toolkit on the host and a CUDA base image, which is listed under [Later](#later).

#### whisper.cpp on macOS

The Mac uses the whisper.cpp build made for Apple hardware, not the generic CPU build that Docker and the other systems use:

- **Apple Silicon (arm64).**
  - The build flags are `GGML_METAL=ON` with `GGML_METAL_EMBED_LIBRARY=ON`, `WHISPER_COREML=ON` and `WHISPER_COREML_ALLOW_FALLBACK=ON`.
    - Metal runs the decoder on the GPU. The Metal shaders are embedded in the binary, so no `.metallib` ships beside it.
    - Core ML runs the encoder on the Neural Engine, from the model's Core ML encoder.
  - Without that encoder, for example with a model given by `STT_MODEL_PATH`, whisper.cpp falls back to Metal alone, so transcription still works. Only a build with `WHISPER_COREML_ALLOW_FALLBACK=ON` does: otherwise whisper.cpp 1.8.2 refuses to start (measured on an Apple M5).
  - The first use of a Core ML encoder compiles it for the Neural Engine, which takes from seconds to minutes. The setup ends with a warm-up transcription of a short silent sample, so the person's first voice message is not the one that waits. The progress shows this step as "Preparing speech recognition for this Mac".
- **Intel (x64).** Accelerate (`GGML_BLAS=ON` with the Apple BLAS vendor). The Intel Macs that macOS still supports have no Neural Engine, and their GPUs gain little with Metal.
- **The parts.** The archive of each Mac architecture carries its own `whisper-cli`, and the checksums constant lists the Core ML encoders only for `darwin-arm64`. `ISpeechSetupPort` reports the encoder as one more part to install, with its size in the dialog's total.
- **Changing the model** downloads both the model and its encoder on Apple Silicon, and the warm-up runs again.
- **Docker on a Mac** runs a Linux container with no access to Metal or the Neural Engine. The native speed comes from the desktop app or from `pnpm dev` on the Mac itself.

### Packaging

The stages run in this order, on a runner of the target's platform and architecture:

1. `pnpm install`, then `pnpm build`, which builds `protocol` before `server` and `web`.
2. **Server.** `pnpm --filter @agent-remote-control/server deploy --prod --config.node-linker=hoisted build/resources/server`, the same deploy as the Dockerfile's `prod-deps` stage.
   - It is hoisted because electron-builder copies pnpm's symlinked layout unreliably on Windows.
   - It runs on the target runner, so the native modules match the target.
   - `stage-resources.mjs` then removes the agent CLIs that the ACP bridges pull in as dependencies (see [The package](#the-package)).
   - It runs with the pinned Node.js, so the prebuilt native binaries match the runtime that loads them.
3. **Web.** The default build of `packages/web` (not `p2p`) into `build/resources/web`.
4. **Toolchain.** `fetch-toolchain.mjs` into `build/resources/toolchain`.
5. **Smoke test.** Before the installer, `smoke-server.mjs` starts `build/resources/server` with the staged Node.js of the toolchain (not the runner's), on a free port with a temporary `DATA_DIR`, waits for `GET /health`, then stops it. It catches a native module built for another ABI, a dependency `pnpm deploy` dropped, and a path that only works inside the repository, all of which would otherwise surface on a user's machine.
6. **Installer.** `electron-builder --publish never` with `extraResources` for the three folders, outside the asar archive, because Node.js loads and spawns their files by path.

`electron-builder.yml`:

- **Identity.** `appId: work.douglasjunior.arc` and `productName: ARC`.
  - `extraMetadata.name: arc-desktop` names the per-user NSIS folder (`%LOCALAPPDATA%\Programs\arc-desktop`), the Linux executable and `.desktop` file, and the update cache folder. The workspace keeps its own `name` (`@agent-remote-control/desktop`) for pnpm. An existing NSIS install keeps its folder: the installer reads `InstallLocation` from the registry.
  - `extraMetadata.productName: ARC` is what Electron reports as `app.name` in the packaged app: the macOS menu shows it in About, Hide and Quit, and Linux uses it as `WM_CLASS`, which matches `StartupWMClass` of the `.desktop` file. The `productName` of the builder configuration only names the installers and the bundle and does not reach the packaged `package.json`.
- **Version.** electron-builder takes the version from `packages/desktop/package.json`, and electron-updater compares it with `latest*.yml`. `desktop.yml` sets it from the release tag (`extraMetadata.version`, the tag without a leading `v`) so every installer and update file carries the release's version; the file in git stays `0.0.0`.
- **`artifactName: ARC-${arch}.${ext}`.** No version in the name, so the "latest" links never change.
- **macOS.**
  - Targets: `dmg` and `zip`, one build per architecture, chosen with `--arm64` or `--x64` on the command line. The targets carry no `arch`: with one there, electron-builder ignores the command-line flag. The `zip` feeds the update, because Squirrel.Mac installs only from a `zip`.
  - The `dmg` itself is not signed (`dmg.sign: false`, the default): Gatekeeper checks the app inside it, and a signed `dmg` conflicts with notarization.
  - `hardenedRuntime: true` and `notarize: true`.
  - The bundled `node` runs under the hardened runtime, so `entitlementsInherit` grants `com.apple.security.cs.allow-jit` and `allow-unsigned-executable-memory` for V8. electron-builder signs every Mach-O file in the bundle, including `node` and the `.node` modules.
- **Windows.** `nsis` (x64), per user, no admin rights.
- **Linux.** `AppImage` (x64) with `toolsets.appimage: "1.0.3"`. The default runtime needs `libfuse2`, which Ubuntu 22.04 and later do not install; this static runtime embeds it and needs only the kernel's FUSE module and `fusermount3`, present on desktop distributions.
- **Debian and Ubuntu.** A `deb` (x64) beside the AppImage. `linux.maintainer` is `Douglas Nassif Roma Junior <opensource@douglasjunior.work>`, the project's public address; no personal address goes into the package. The `deb` also needs `homepage` (the GitHub repository) in `packages/desktop/package.json`, which electron-builder copies into the package. A `deb` gets no automatic update: electron-updater replaces only an AppImage on Linux, so `app-update.factory.ts` picks the unsupported adapter when `APPIMAGE` is unset.
- **Icons.** One source, `packages/desktop/branding/arc.svg`. `build-icons.mjs` (run by hand when the art changes, with `rsvg-convert` from librsvg) writes the PNGs into `packages/desktop/build/`, the default `buildResources`, and they are committed. electron-builder only converts a PNG and never crops it, so each platform gets its own crop:
  - `icon-mac.png` (`mac.icon`): a rounded square of 824 px centered in 1024 px, the macOS app icon grid, since macOS applies no mask.
  - `icon.png` (`win.icon`, `linux.icon`): a rounded square edge to edge, from which electron-builder makes the `.ico` and the AppImage icon.
  - The tray needs its own small icons: a template image on macOS (`trayTemplate.png` and `@2x`, black on transparent, so the menu bar tints it) and a colored 32 px PNG elsewhere.
- **`publish`.** `provider: github`, so electron-updater reads `latest*.yml` from the releases.

### Updates

**`IAppUpdatePort`** has one adapter per kind of installation, chosen by the factory:

- **`electron-updater`.**
  - macOS: `zip`, through Squirrel.Mac, which requires a signed app.
  - Windows: NSIS.
  - Linux: the AppImage.
- **Unsupported.** The app run from source, and a Linux install outside an AppImage.

**`AppUpdateWorkflow`.** The update flow:

- **Checks.** At launch, every 4 hours, and on resume from sleep.
- **Download.** A newer version downloads by itself (`autoDownload` and `autoInstallOnAppQuit` off, `allowDowngrade` off).
- **Install.** It waits for the person: the tray and a bar in the window offer "Restart to update". Install sends `shutdown` to the server and calls `quitAndInstall`. A failure falls back to a link to the installer on the release page.
- **macOS outside Applications.** The offer is "Move to Applications" (`app.moveToApplicationsFolder()`), since Squirrel.Mac does not replace an app outside it.
- **Linux.** Installing replaces the AppImage and opens the new one while this one is still quitting, so the single-instance lock is released first and taken again on failure.
- **Pre-releases.** They reach only installations with "Get pre-releases" on in the preferences (`allowPrerelease`).
- **Failures.** They go to the log and never block the launch.

### Release

**`desktop.yml`** runs on every published release, beside `publish.yml` and `deploy-remote-access.yml`:

| Runner | Output |
|---|---|
| `macos-15` | macOS arm64 `dmg` and `zip` |
| `macos-15-intel` | macOS x64 `dmg` and `zip` |
| `windows-latest` | Windows x64 NSIS installer |
| `ubuntu-22.04` | Linux x64 AppImage, built on the oldest supported glibc so it runs on older distributions |

- **Assets.** Each job uploads its installer and its `latest*.yml` to the GitHub release.
- **One `latest-mac.yml`.** The two macOS jobs each write a `latest-mac.yml`, and the second upload would replace the first, leaving one architecture without updates. The macOS jobs upload theirs as workflow artifacts instead, and a final job joins them with `merge-mac-feeds.mjs`: it joins their `files` lists into one `latest-mac.yml` (keeping `version` and `releaseDate`, which match) and uploads it. electron-updater on a Mac picks the file whose name carries its own architecture.
- **Pre-releases** build too, and reach only installations that opt in.
- **`workflow_dispatch`** builds unsigned installers from any branch as workflow artifacts, for testing.

**Signing**, from secrets:

- **macOS.** Developer ID Application certificate (`CSC_LINK`, `CSC_KEY_PASSWORD`). Notarization through an App Store Connect API key (`APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`), which does not depend on a person's Apple ID password.
- **Windows.** Azure Trusted Signing (`AZURE_*`) or an OV certificate (`WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`).
- **Without the secrets.** The workflow builds unsigned installers and says so in the release notes. macOS refuses to open them ("damaged"), so on macOS signing is a requirement for release, not a polish item. Windows shows a SmartScreen warning.
- **macOS updates need the Developer ID.** Squirrel.Mac installs a new app only if it meets the *designated requirement* of the running one. With a Developer ID, that is the Team ID plus the bundle id, which every signed release meets, also after the certificate is renewed. An ad hoc signature's requirement is the hash of that very build, which no new version meets: the download finishes and the install fails. A Mac that installed an unsigned or ad hoc build reinstalls once from the `dmg`, then updates normally.
- **Signed but not notarized** (the certificate without the notarization key): electron-builder warns and goes on. The app opens only after Settings › Privacy & Security › "Open Anyway", and from macOS 15 on the right-click › Open shortcut does not skip the warning. A release needs both.
- **Release builds refuse to be unsigned.** In `desktop.yml` on a published release, `mac.forceCodeSigning: true` (through `-c.mac.forceCodeSigning=true`) makes a missing identity fail the job instead of shipping an app that macOS calls damaged. `workflow_dispatch` builds leave it off.

**Getting the Apple credentials** (delivery 5.10). Each step has an owner; only step 2 needs the Account Holder of the Apple Developer account, because Apple lets no other role create a Developer ID.

1. **Certificate request (CSR)**, on the Mac that keeps the private key: Keychain Access › Certificate Assistant › Request a Certificate From a Certificate Authority, saved to disk. The private key stays in that Mac's login keychain; the CSR is public.
2. **Certificate**, by the Account Holder, at developer.apple.com › Certificates › + › **Developer ID Application**, profile type **G2 Sub-CA**, with the CSR. The `.cer` is public too. Developer ID Installer, Apple Distribution and Mac Installer Distribution do not fit: the first signs `.pkg` files, and the other two are for the Mac App Store only.
3. **Install**, on the Mac of step 1: the **Developer ID - G2** intermediate from apple.com/certificateauthority first (without it `codesign` does not see the identity), then the `.cer`. `security find-identity -v -p codesigning` lists `Developer ID Application: <name> (<Team ID>)`.
4. **Export** the certificate with its private key as a password-protected `.p12`, kept in a password manager, never in git: base64 into the `CSC_LINK` secret, the password into `CSC_KEY_PASSWORD`. Renew before expiry by repeating steps 1–4, and never revoke the old certificate: revoking stops already installed apps from opening.
5. **Notarization key**: an App Store Connect **team** API key (Users and Access › Integrations › App Store Connect API › Team Keys, role Developer). Individual keys do not work with `notarytool`. The Account Holder requests API access once; an Admin creates the key. The `.p8` downloads once: base64 into `APPLE_API_KEY` (the workflow writes it to a file and passes the path), with `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`.

**Checking a signed build:** `codesign -dv --verbose=2 ARC.app` shows the Team ID and `runtime` in the flags; `spctl --assess -vv --type execute ARC.app` answers `accepted` with `source=Notarized Developer ID`; `xcrun stapler validate ARC.app` confirms the stapled ticket. A rejected notarization prints a submission id, and `xcrun notarytool log <id>` with the same key shows the reason.

[Build and release](build-and-release.md) describes the workflow, its secrets and how to test an installer from `workflow_dispatch`.

### Delivery plan

Each delivery is one pull request from `main`. It passes `pnpm ts`, `pnpm lint`, `pnpm test:cov` and, when an entry point changes, `pnpm test:e2e`. It updates `AGENTS.md` and the skills it touches.

| # | Delivery | Scope | Depends on |
|---|---|---|---|
| 5.1 | **Server ready to be supervised** | `.node-version` (`ci.yml`, Dockerfile `ARG`, `publish.yml`); `ARC_ENV_FILE`; `HOST`; `IUserPathPort` with `ARC_TOOLCHAIN_DIR`; the `way-in` module replacing `startup-banner`; the `host-supervisor` module, `supervisor-message.ts` and `shutdown`; `IProcessRunnerPort.reexec()` removed (only its tests call it). Skills: logging, remote-access, web-channel, settings, a new `host-supervisor` skill; `AGENTS.md` structure | — |
| 5.2 | **Desktop shell in development** | `packages/desktop` without update and notifications: supervisor, output, port picker, projects folder on first launch, windows, navigation guard, shutdown, tray, single instance, preferences, fatal error reporter, `sign-dev-electron.mjs`, `pnpm dev:desktop`; the `/?share=1` query in the web app. New `desktop` skill | 5.1 |
| 5.3 | **Native notifications** | Composite `IPushNotifierPort`, `notify`, `notifications.ts`, the `ARCDesktop` user agent and the hidden "Notify me on this device". Skills: push-notifications, desktop | 5.2 |
| 5.4 | **Agent detection** | [Tasks of delivery 5.4](#tasks-of-delivery-54): the installer deleted, `IAgentCliResolverPort`, `ListAgentAvailabilityUseCase`, `agents.availability`, `AgentCliMissingError`, `cross-spawn` in the process runner, the `PATH` order, the entrypoint recipes, Settings › Agents. Skills: agent-port, web-channel, web-app, settings, host-supervisor; `AGENTS.md`, README | 5.1 |
| 5.5 | **First run** | The requirements check and the wizard of the web app | 5.4 |
| 5.6 | **Speech tools** | `speech-tools.yml` building `whisper-cli` and the minimal ffmpeg for macOS arm64 (Metal and Core ML) on `macos-15`, macOS x64 (Accelerate) on `macos-15-intel`, Windows x64 on `windows-latest` and Linux x64 on `ubuntu-22.04`, both with dynamic backends (CPU variants and Vulkan) and a separate CUDA archive, plus the checksums of the models and the Core ML encoders, and the first `speech-tools-<version>` release | — |
| 5.7 | **Speech setup** | `ISpeechSetupPort`, `InstallSpeechToolsUseCase`, binary resolution, `install-speech.ts` and the Docker entrypoint, the `speech.*` commands and event, the microphone dialog and Settings › Speech. Skills: settings, web-channel, web-app, a new `speech-to-text` skill | 5.1, 5.6 |
| 5.8 | **Packaging** | `fetch-toolchain.mjs`, `stage-resources.mjs` with the removal of the agent CLIs, its guard and the size print ([The package](#the-package)), `smoke-server.mjs`, `build-icons.mjs` and the committed icons, the separate `userData` of development, `electron-builder.yml` with fuses, `pnpm package:desktop` for the current machine | 5.2 |
| 5.9 | **Updates and release pipeline** | `update/`, `desktop.yml` with `workflow_dispatch`, the version from the tag, `merge-mac-feeds.mjs`, the build and release guide. Unsigned until the certificates exist | 5.8 |
| 5.10 | **Signing and notarization** | Secrets and `electron-builder.yml`, once the Apple Developer account and the Windows certificate exist | 5.9 |
| 5.11 | **Every setting from the interface** | Catalog entries for every variable the server reads, the ESLint rule, the boot-time reads through the settings store, `kind: 'secret'`, server-side validation, `restart`, `portInUse` and `setting` over the supervisor channel, "Restart now", and the Settings screens with source, badge and reset. Skills: settings, web-app, web-channel; README and the Docker documentation | 5.1 |

**Open in the branch's 5.2, 5.8, 5.9 and 5.10.** The code on `docs/desktop-app` still lacks these parts of the plan above:

- The separate `userData` of development (`ARC Dev`) in `main.ts`, before the single-instance lock.
- `extraMetadata.productName: ARC` in `electron-builder.yml` (the top-level `productName` does not reach `app.name`).
- `homepage` in `packages/desktop/package.json` for the `deb`.
- `smoke-server.mjs` and its step in `desktop.yml`, before `electron-builder`.
- `build-icons.mjs`, `branding/arc.svg` and the per-platform icons in `packages/desktop/build/`. `electron-builder.yml` points at `../web/public/icons/icon-512.png`, which has no macOS grid and no tray variants.
- `-c.mac.forceCodeSigning=true` on release builds once the certificate exists (5.10).

5.1 and 5.6 can start together. After 5.1, 5.2, 5.4, 5.7 and 5.11 can run in parallel, and after 5.2, so can 5.3 and 5.8.

### Verification

**Coverage.** 100% on:
- **Server:** the IPC adapter, `WayInService` and its presenters, the composite notifier, `IUserPathPort` (login shell output with text before `PATH=`, timeout, Windows registry with `%VAR%` and accents, the folder order), agent detection with the Claude Code and Codex resolution and the Windows process runner, the speech setup (resume, checksum mismatch, no disk space, cancel, a setup shared by two devices), the catalog (no `process.env` read outside it, precedence, secrets never sent back, lock-out refusals, restart on save), `ARC_ENV_FILE` unset, empty and set.
- **Desktop:** the staging guard, restart with backoff, tree kill, port fallback, the navigation guard, the shutdown deadline, and each update state.

**End to end, on clean machines.** A new macOS user account on Apple Silicon and on an Intel Mac, a Windows 11 VM, an Ubuntu 24.04 VM with GNOME and a Fedora VM with KDE, none with Node.js, pnpm or developer tools. On each one:
- Install, open, and see the window signed in; quit and open again, and stay signed in.
- Open the app with no agent CLI on the machine and follow the wizard's link; install one, press "Check again" and sign in. Install a second one from a terminal while the app is open, then "Check again".
- On the first launch, choose a projects folder with a space and an accent in its name, then create a project and see its preview. Choose a OneDrive or iCloud folder and see the warning. Unplug a drive that holds the projects folder and open the app. Run a task in a worktree on Windows with a long project name.
- Close the window and get a native notification when a question opens; click it and land on the conversation.
- Scan the QR code with a phone over mobile data. Turn on LAN access and open the LAN link on the same Wi-Fi; the phone still offers "Notify me on this device".
- Press the microphone, install speech recognition from the dialog, and see the first message transcribed. Cut the network halfway and see it resume.
- Check the device Settings › Speech reports. Test on machines with an NVIDIA GPU (Vulkan, then the CUDA download), an AMD GPU, an Intel integrated GPU only, and no GPU at all (a VM). Break the GPU driver and see transcription fall back to the CPU.
- Change a live setting, a restart setting (the port) and the projects folder from Settings, and stay signed in after each.
- Quit, and find no `node`, agent, dev server or `whisper-cli` process left.
- Turn on start at login, restart the machine, and reach ARC from the phone without opening it.
- Update from one pre-release to the next, and find conversations, projects and sign-in intact.

### Later

- **An agent installer** in the app, for people who never open a terminal.
- **A Docker image with GPU speech to text** (CUDA base image, NVIDIA Container Toolkit on the host).
- **Sandbox by default.** Agents confined to the project folder at minimum, ideally inside a container.
- **More packages.** Linux arm64, `rpm`, and the Microsoft Store, whose own signing removes the need for a Windows certificate.
- **Not the Mac App Store.** Every app there runs in the App Sandbox, inherited by its child processes, which may then run only what is inside the bundle and touch only what the person picks in a dialog. ARC's agents run the person's own CLIs, read `~/.claude`, `~/.codex`, `~/.gitconfig` and SSH keys, and run `git`, `pnpm` and tests in the projects folder. Guideline 2.5.2 also forbids running code that is not in the bundle. A `mas` build packages and signs without errors and fails only at run time and in review.

## Stage 6: Publish

Future; not detailed yet.

- A "Publish my site" button that deploys to Netlify, Vercel or Cloudflare Pages using the user's own account.
