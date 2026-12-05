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
| [5](#stage-5-installer-for-non-developers) | Installer for non-developers | Future |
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

## Stage 5: Installer for non-developers

Future; not detailed yet.

- A desktop tray app (Tauri or Electron) that embeds the Node service.
- A first-run wizard that detects the installed agent CLIs, helps with login and shows the pairing QR code.
- Sandbox by default: agents confined to the project folder at minimum, ideally inside a container.

## Stage 6: Publish

Future; not detailed yet.

- A "Publish my site" button that deploys to Netlify, Vercel or Cloudflare Pages using the user's own account.
