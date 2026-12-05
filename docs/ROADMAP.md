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
| Platforms | **macOS, Windows and Linux from the first release**: macOS arm64 and x64, Windows x64, Linux x64 (AppImage) | [Platform support](#platform-support) lists what differs on each one. Linux arm64 and a `deb` package come later. |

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

An app opened from the Finder, the Start menu or a Linux launcher does not inherit the terminal's `PATH`. Agent CLIs installed with Homebrew, in `~/.local/bin` or by a Node.js version manager would not be found. A CLI installed while the app is open is not on the `PATH` the process received either.

The server owns its `PATH` through **`IUserPathPort`** in the `paths` module, so the fix also serves `pnpm dev` and Docker:

- **`refresh()`** merges the user's current `PATH` in front of the process `PATH`, each folder once. On Windows, folders are compared case-insensitively and without the trailing slash.
  - **macOS and Linux:** it runs `$SHELL -ilc env` and takes the last `PATH=` line, since rc files may print text. It closes stdin, because an interactive rc that reads the terminal would wait forever, and kills with `SIGKILL` after 5 s, because an interactive shell ignores `SIGTERM`.
  - **Windows:** it reads the machine and user `Path` from the registry with PowerShell, printing UTF-8 JSON. `reg query` prints in the console's OEM code page and would corrupt folder names with accents. It expands `%VAR%` with the process, machine and user variables, in Windows' order.
  - A failure or a timeout keeps the current `PATH`, and simultaneous calls share one read.
- **Pinned folders.** `ARC_TOOLCHAIN_DIR/bin` and `AGENT_TOOLS_DIR/bin` stay in front of every refresh.
- **When it runs.** Once on boot, and again when an agent CLI is not found and when "Check again" is pressed in Settings › Agents.

`ARC_TOOLCHAIN_DIR` is an `envOnly` setting, unset outside the desktop app.

### Configuration of the server

The desktop app configures the server with the environment variables the server documents:

| Variable | Desktop value |
|---|---|
| `ARC_ENV_FILE` | Empty: no `.env` is read |
| `DATA_DIR` | `<userData>/data` (`app.getPath('userData')`) |
| `WORKSPACE_DIR` | `~/ARC Projects`, changeable in the preferences |
| `PORT` | The saved port (see below) |
| `HOST` | `127.0.0.1`, or `0.0.0.0` with "Reachable from devices on this Wi-Fi" on |
| `WEB_STATIC_DIR` | `<resources>/web` |
| `ARC_TOOLCHAIN_DIR` | `<resources>/toolchain` |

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

### Talking to the server

`fork` opens an IPC channel. The **`host-supervisor`** module of the server owns it, so no other module touches `process.send`:

- **`ISupervisorPort`**, with `ProcessIpcSupervisorAdapter` when `process.send` exists and a no-op adapter otherwise.
- **Messages** are defined by a zod schema in `packages/protocol/src/supervisor-message.ts`, and both ends parse them.

| Direction | Message | When |
|---|---|---|
| Server → app | `ready { token, wayIn }` | The server listens |
| Server → app | `wayIn { lanUrl?, remoteLink? }` | The remote link or the LAN address changes |
| Server → app | `notify { title, body, conversationId }` | A question opens, a turn ends, an agent stops |
| App → server | `shutdown` | Quit, update, restart |

The token travels over IPC only, never on a command line that `ps` would show.

**The way in.** The **`way-in`** module replaces `startup-banner`:

- **`WayInService`** computes the remote link, the LAN URL (when not on loopback) and the token. It announces them to every registered **`IWayInPresenterPort`**: once ready, then on every change, never the same value twice.
- **Terminal presenter.** It is the current banner (QR code, colors, `ITerminalPort`), registered when stdout is a TTY.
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
│   ├── server/
│   │   ├── server-supervisor.ts      # fork, ready, exit, restart with backoff, shutdown, tree kill
│   │   ├── server-output.ts          # last lines in memory, server-output.log with rotation
│   │   └── port-picker.ts            # saved port, free-port fallback
│   ├── windows/
│   │   ├── main-window.ts            # BrowserWindow on the server origin, /#token= on every load, window state
│   │   ├── splash-window.ts          # starting, error with "Try again" and "Open the log folder"
│   │   └── navigation-guard.ts       # will-navigate, will-redirect, setWindowOpenHandler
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

- **Build.** The main process is TypeScript compiled to ES modules by the repository's `typescript` (TS 6), like `protocol`. There is no renderer to bundle.
- **Tests.** Every file except `main.ts` takes its Electron, `child_process` and file system dependencies through its constructor, and Rstest covers it at 100% like the other packages.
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
| Speech to text | whisper.cpp with Metal on arm64 | whisper.cpp on CPU, `.exe` | whisper.cpp on CPU |

### Agents and first run

The agent install recipes of `docker-entrypoint.sh` move into the server behind **`IAgentInstallerPort`** (agent module). Docker and the desktop app then install agents the same way:

| Agent | Install |
|---|---|
| Claude Code | Bundled: a link from `AGENT_TOOLS_DIR/bin/claude` to the platform binary of `@anthropic-ai/claude-agent-sdk` in the server's `node_modules` |
| Codex | Bundled: resolved from the server's dependencies, nothing to install |
| Copilot, OpenCode | `npm install --global --prefix AGENT_TOOLS_DIR` of `@github/copilot` and `@opencode/cli`, with the toolchain's npm |
| Cursor, Antigravity | Their official install scripts on macOS and Linux. On Windows, "Install" opens their official instructions and "Check again" refreshes the `PATH` |

- **`AGENT_TOOLS_DIR`.** An `envOnly` setting, default `DATA_DIR/agents`. The Docker image sets it to `/home/node/.local`, which is already on its `PATH`.
- **Docker entrypoint.** It keeps `ARC_AGENTS` and `ARC_AGENTS_UPDATE` and calls `node dist/install-agents.js`, an entry point beside `migrate-legacy.ts` that runs the same use case. The README and the Docker documentation describe it.
- **Settings › Agents.** It offers "Install", "Update" and "Check again" for each agent, through new `agents.install` commands. The existing `auth.*` flow signs in.

**First run.** A short wizard in the web app, shown while no agent is signed in. It also helps people who run Docker:

1. **Requirements.** The server checks `git` and, on macOS, offers to install the Xcode Command Line Tools. It names what is missing in plain words.
2. **Agent.** It installs one agent and signs in to it.
3. **Phone.** It turns on remote access and shows the QR code.
4. **First project.** The "New project" dialog.

### Speech to text

The server transcribes voice messages with whisper.cpp (`whisper-cli`), and ffmpeg converts the audio first. The Docker image builds both and downloads a model on boot. A desktop install, or a server run with `pnpm dev`, has neither. The setup is therefore part of the server and runs the first time someone uses the microphone, from any device and over any connection.

**What is installed**, in `DATA_DIR/speech/`:

| Part | Source | Size |
|---|---|---|
| `whisper-cli` | Built by ARC's `speech-tools.yml` workflow from a pinned whisper.cpp tag, per platform and architecture: Metal and the embedded Metal library on macOS arm64, `GGML_NATIVE=OFF` everywhere so it runs on any CPU of the architecture | A few MB |
| `ffmpeg` | Built by the same workflow from a pinned FFmpeg release, LGPL, with only what voice messages need: the WebM, Ogg, MP4 and WAV demuxers, the Opus, Vorbis, AAC, MP3 and PCM decoders, the PCM encoder and the resampler | A few MB |
| Model | `ggml-<STT_MODEL>.bin` from the whisper.cpp model repository on Hugging Face, into `DATA_DIR/models/`, the folder Docker uses | 466 MB for `small` |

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

### Packaging

The stages run in this order, on a runner of the target's platform and architecture:

1. `pnpm install`, then `pnpm build`, which builds `protocol` before `server` and `web`.
2. **Server.** `pnpm --filter @agent-remote-control/server deploy --prod --config.node-linker=hoisted build/resources/server`, the same deploy as the Dockerfile's `prod-deps` stage.
   - It is hoisted because electron-builder copies pnpm's symlinked layout unreliably on Windows.
   - It runs on the target runner, so the native modules and `@anthropic-ai/claude-agent-sdk`'s platform binary match the target.
   - It runs with the pinned Node.js, so the prebuilt native binaries match the runtime that loads them.
3. **Web.** The default build of `packages/web` (not `p2p`) into `build/resources/web`.
4. **Toolchain.** `fetch-toolchain.mjs` into `build/resources/toolchain`.
5. **Installer.** `electron-builder --publish never` with `extraResources` for the three folders, outside the asar archive, because Node.js loads and spawns their files by path.

`electron-builder.yml`:

- **Identity.** `appId: work.douglasjunior.arc`, `productName: ARC`, and `extraMetadata.name: arc-desktop`, which names the install folder and the Linux executable.
- **`artifactName: ARC-${arch}.${ext}`.** No version in the name, so the "latest" links never change.
- **macOS.**
  - Targets: `dmg` and `zip`, one build per architecture. The `zip` feeds the update.
  - `hardenedRuntime: true` and `notarize: true`.
  - The bundled `node` runs under the hardened runtime, so `entitlementsInherit` grants `com.apple.security.cs.allow-jit` and `allow-unsigned-executable-memory` for V8. electron-builder signs every Mach-O file in the bundle, including `node` and the `.node` modules.
- **Windows.** `nsis` (x64), per user, no admin rights.
- **Linux.** `AppImage` (x64) with `toolsets.appimage: "1.0.3"`. That runtime embeds FUSE, which Ubuntu 22.04 and later lack (`libfuse2`).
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
- **Pre-releases** build too, and reach only installations that opt in.
- **`workflow_dispatch`** builds unsigned installers from any branch as workflow artifacts, for testing.

**Signing**, from secrets:

- **macOS.** Developer ID Application certificate (`CSC_LINK`, `CSC_KEY_PASSWORD`). Notarization through an App Store Connect API key (`APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`), which does not depend on a person's Apple ID password.
- **Windows.** Azure Trusted Signing (`AZURE_*`) or an OV certificate (`WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`).
- **Without the secrets.** The workflow builds unsigned installers and says so in the release notes. macOS refuses to open them ("damaged"), so on macOS signing is a requirement for release, not a polish item. Windows shows a SmartScreen warning.

[Build and release](build-and-release.md) describes the workflow, its secrets and how to test an installer from `workflow_dispatch`.

### Delivery plan

Each delivery is one pull request from `main`. It passes `pnpm ts`, `pnpm lint`, `pnpm test:cov` and, when an entry point changes, `pnpm test:e2e`. It updates `AGENTS.md` and the skills it touches.

| # | Delivery | Scope | Depends on |
|---|---|---|---|
| 5.1 | **Server ready to be supervised** | `.node-version` (`ci.yml`, Dockerfile `ARG`, `publish.yml`); `ARC_ENV_FILE`; `HOST`; `IUserPathPort` with `ARC_TOOLCHAIN_DIR`; the `way-in` module replacing `startup-banner`; the `host-supervisor` module, `supervisor-message.ts` and `shutdown`; `IProcessRunnerPort.reexec()` removed (only its tests call it). Skills: logging, remote-access, web-channel, settings, a new `host-supervisor` skill; `AGENTS.md` structure | — |
| 5.2 | **Desktop shell in development** | `packages/desktop` without update and notifications: supervisor, output, port picker, windows, navigation guard, shutdown, tray, single instance, preferences, fatal error reporter, `sign-dev-electron.mjs`, `pnpm dev:desktop`; the `/?share=1` query in the web app. New `desktop` skill | 5.1 |
| 5.3 | **Native notifications** | Composite `IPushNotifierPort`, `notify`, `notifications.ts`, the `ARCDesktop` user agent and the hidden "Notify me on this device". Skills: push-notifications, desktop | 5.2 |
| 5.4 | **Agent installer** | `IAgentInstallerPort`, `AGENT_TOOLS_DIR`, `install-agents.ts`, the `agents.install` commands, Settings › Agents, the Docker entrypoint and its documentation. CI builds the Docker image | 5.1 |
| 5.5 | **First run** | The requirements check and the wizard of the web app | 5.4 |
| 5.6 | **Speech tools** | `speech-tools.yml` building `whisper-cli` and the minimal ffmpeg for macOS arm64 and x64, Windows x64 and Linux x64, and the first `speech-tools-<version>` release | — |
| 5.7 | **Speech setup** | `ISpeechSetupPort`, `InstallSpeechToolsUseCase`, binary resolution, `install-speech.ts` and the Docker entrypoint, the `speech.*` commands and event, the microphone dialog and Settings › Speech. Skills: settings, web-channel, web-app, a new `speech-to-text` skill | 5.1, 5.6 |
| 5.8 | **Packaging** | `fetch-toolchain.mjs`, `stage-resources.mjs`, `electron-builder.yml` with fuses, `pnpm package:desktop` for the current machine | 5.2 |
| 5.9 | **Updates and release pipeline** | `update/`, `desktop.yml` with `workflow_dispatch`, the build and release guide. Unsigned until the certificates exist | 5.8 |
| 5.10 | **Signing and notarization** | Secrets and `electron-builder.yml`, once the Apple Developer account and the Windows certificate exist | 5.9 |

5.1 and 5.6 can start together. After 5.1, 5.2, 5.4 and 5.7 can run in parallel, and after 5.2, so can 5.3 and 5.8.

### Verification

**Coverage.** 100% on:
- **Server:** the IPC adapter, `WayInService` and its presenters, the composite notifier, `IUserPathPort` (login shell output with text before `PATH=`, timeout, Windows registry with `%VAR%` and accents), the agent installer, the speech setup (resume, checksum mismatch, no disk space, cancel, a setup shared by two devices), `ARC_ENV_FILE` unset, empty and set.
- **Desktop:** restart with backoff, tree kill, port fallback, the navigation guard, the shutdown deadline, and each update state.

**End to end, on clean machines.** A new macOS user account on Apple Silicon and on an Intel Mac, a Windows 11 VM, an Ubuntu 24.04 VM with GNOME and a Fedora VM with KDE, none with Node.js, pnpm or developer tools. On each one:
- Install, open, and see the window signed in; quit and open again, and stay signed in.
- Install and sign in to one agent from the wizard; install a second one from a terminal while the app is open, then "Check again".
- Create a project in `~/ARC Projects` (a folder name with a space) and see its preview. Run a task in a worktree on Windows with a long project name.
- Close the window and get a native notification when a question opens; click it and land on the conversation.
- Scan the QR code with a phone over mobile data. Turn on LAN access and open the LAN link on the same Wi-Fi; the phone still offers "Notify me on this device".
- Press the microphone, install speech recognition from the dialog, and see the first message transcribed. Cut the network halfway and see it resume.
- Quit, and find no `node`, agent, dev server or `whisper-cli` process left.
- Turn on start at login, restart the machine, and reach ARC from the phone without opening it.
- Update from one pre-release to the next, and find conversations, projects and sign-in intact.

### Later

- **GPU speech to text** on Windows and Linux (CUDA, Vulkan), offered as a separate download.
- **Sandbox by default.** Agents confined to the project folder at minimum, ideally inside a container.
- **More packages.** Linux arm64, `deb` and `rpm`, and the Microsoft Store, whose own signing removes the need for a Windows certificate.

## Stage 6: Publish

Future; not detailed yet.

- A "Publish my site" button that deploys to Netlify, Vercel or Cloudflare Pages using the user's own account.
