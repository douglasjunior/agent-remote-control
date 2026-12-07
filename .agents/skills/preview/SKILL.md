---
name: preview
description: >
  Live preview of a project or of one of its task folders: the preview module (PreviewSessionsService, the
  IPreviewProcessPort, IPreviewNetworkPort and IPreviewBundlePort adapters, the open, start, show and list use cases),
  the dev and bundled modes, the dev command and the build, readiness polling, one preview per folder and mode,
  keeping a set-up preview open, stopping on idle and on shutdown, the preview.* commands and events of the web channel, and the web
  preview panel with its target select and iframe. Use when working with the dev server or the build of a project, its
  port, the preview panel, or the preview of a task folder.
---

# Preview

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: how the dev server or the build starts or stops, the
> states, the commands and events, the idle rule or the panel. A refactor that keeps the described behaviour leaves it
> alone.

`packages/server/src/modules/preview/` runs the dev server or the build of a folder on this machine so the web app can
show it in a browser beside the chat. The folder is a project folder, or the task folder of a task of a conversation.

## Targets

- A command names a `project` and, for a task folder, `task: { conversationId, taskId }`. `PreviewTargetService.resolve`
  turns it into a folder and never accepts a path: an unknown project is refused; a task must be a `task` on the board of
  the conversation (`IArtifactsPort`) whose `projectName` is the project, and its folder must exist
  (`ITaskFoldersPort.exists`, the folder `resolvePath(conversationId, taskId)`), otherwise it is refused with "Unknown
  task" or "has no folder yet". A task folder mirrors its project, so the project's commands run in it unchanged.
- `PreviewTargetService.resolveTask(conversationId, taskId)` resolves a task of the conversation to its project and task folder without requiring the caller to name the project.
- `ListPreviewTasksUseCase` answers `preview.targets` with the ids of the conversation's tasks whose folder exists.
- The workspace module owns the news of task folders: `GitTaskFoldersAdapter` calls `ITaskFoldersChangeNotifierPort.notify({ conversationId, taskId, change })`
  with `created` when a folder appears (not when an existing one is completed) and `released` when a release removed one
  that existed (not when it kept it). `ReleaseTaskFoldersUseCase` runs `ITaskFoldersPort.release` inside
  `IPreviewReleasePort.duringRelease` (`PreviewSessionsService`): while a folder's release runs, new previews in it are
  blocked (`open`, `start` and `show` refuse with `PREVIEW_RELEASING_ERROR`; `PreviewSessionsService.start` returns
  `stopped` with reason `released`) and its dev and bundled sessions are stopped (as `idle`, a stop panels reopen)
  and awaited before `release` deletes the folder. `duringRelease` returns the work's result
  (`{ released: boolean }`) and decides the outcome once the block ends: the stopped sessions are published again as
  `stopped` with `released` when the folder was removed, and as `idle` when it stayed (uncommitted work, a git refusal,
  a missing repository) or the work failed, which makes their panels open the previews again. `WebPreviewService` broadcasts `preview.targets` for the conversation on either change.
- `ShowPreviewUseCase.execute({ conversationId, project?, taskId?, timeoutMs?, signal? })` resolves the target, starts its dev preview, waits until it is running or fails (up to `SHOW_PREVIEW_TIMEOUT_MS`, 90 s, or until `signal` aborts), and emits `IPreviewFocusNotifierPort.notify` when running or still starting after timeout so open web pages of that conversation open the preview panel on that target.
- Previews of different folders run at once, each on its own port.

## Starting

- `OpenPreviewUseCase.execute({ project, task?, mode? })` is what the panel calls (`preview.open`): the server owns "open".
  A project that has recorded the command of the mode (`devCommand` for `dev`, `buildCommand` for `bundled`, see
  `isPreviewConfigured`) always has its preview starting or running, so a `stopped` one is started through
  `StartPreviewUseCase`; a `failed` one stays failed until a retry; a project without the command answers `stopped` with
  `configured: false`. Asking counts as someone looking (`touch`).
- `StartPreviewUseCase.execute({ project, task?, mode?, rebuild? })` resolves the target and starts it in `runFolder`
  (`join(target.folder, workingDir)` when the project's `workingDir` is set) with the commands recorded for the project
  (`IProjectSettingsPort`, see the `projects` skill); it is what `preview.retry`, `preview.rebuild` and
  `ShowPreviewUseCase` call. Without the command of the mode it refuses with "This app isn't ready to preview yet. Ask in
  the chat to set up the preview."; `ShowPreviewUseCase` answers an agent instead that the project has no dev command and
  that it reads the manifest, lockfile and README, records the commands with `project_set_commands` and calls
  `preview_show` again. Only agents and templates record commands; a client never sends one. `mode` is `dev` when left out.
- When `setupCommand` is set (and not a `rebuild` on an already running bundled preview), `PreviewSessionsService` runs it first (`status: 'starting'`, `phase: 'setup'`) in `runFolder` before starting the dev server (`phase: 'start'`) or running the build (`phase: 'build'`). Concurrent starts sharing the same `runFolder` (such as `dev` and `bundled`) serialize on the active setup in that folder rather than spawning two installs at once.
- `dev` runs the project's `devCommand`: the server never guesses a package manager. `{port}` in the command is replaced by the port picked; `HOST=127.0.0.1`, `PORT`,
  `BROWSER=none` and `NO_COLOR` are set too. The web app template passes `--host 127.0.0.1 --port {port} --strictPort`.
  The dev server is reached only on `127.0.0.1` (`PREVIEW_HOST`): a command that binds another interface times out.
- `bundled` runs the project's `buildCommand` and serves the files it writes in `outputDir`
  (`dist` when none is set), relative to `runFolder`. A rebuild (`rebuild: true`, from `preview.rebuild`) runs the build
  again for a running bundled preview without re-running `setupCommand`.

## States (`PreviewSessionsService`)

- `PreviewState` is a union on `status` (`stopped`, `starting` with `phase`, `running` with an optional `proxyPort`, `failed` with `phase`, `error`, `logs` and `logsCut`), so a failure cannot lack what the panel shows.
- One session per folder and mode. `start` while one is `starting` or `running` returns it; after `failed` or `stopped`
  it starts a new process. `step` tracks the phase the session is in, and a failure reports it as `phase`. A dev port comes from `IPreviewNetworkPort.findFreePort(preferredPort?)`, which tries the
  preferred port first and falls back to any free port on `127.0.0.1`. Project-folder dev previews pass the project's
  saved `previewPort` and save the allocated port only when none was saved yet (a transient collision keeps the saved port);
  task folders and bundled previews keep dynamic ports so they never collide with the project folder.
- Dependency watching: a dev session with a `setupCommand` captures a SHA-256 fingerprint of its `runFolder` and, when
  `workingDir` is set, also its project root manifest and lockfiles (`package.json`, `pnpm-lock.yaml`,
  `package-lock.json`, `yarn.lock`, `bun.lock`, `bun.lockb`) via `IFolderWatchPort` before setup runs and again after
  setup finishes; if the fingerprint changed during setup, setup reruns before starting the dev server. It watches
  those folders while the session lives, and when the fingerprint changes it stops the dev server, returns to
  `status: 'starting', phase: 'setup'`, reruns setup through the shared `runFolder` coordination (re-checking if another
  change arrives during a restart, and failing the session if the restart throws), and restarts the dev server.
  Sessions without a `setupCommand` or in `bundled` mode skip watching; the watcher unsubscribes on stop, failure, idle
  stop, shutdown and watcher error.
- Dev: `starting` while the port is probed every 500 ms (`isListening`) for up to 60 s, then starts an authenticated
  HTTP/WebSocket reverse proxy (`IPreviewProxyPort`, `NodePreviewProxyAdapter` binding the `HOST` the main
  server was started with, so a loopback-only server, as the desktop app's, has a loopback-only proxy; preferring `port + 1` for project previews and falling back to port `0`), then `running` with `proxyPort`.
- Bundled: `starting` while the build runs (up to `BUILD_TIMEOUT_MS`, 10 minutes), `running` when it exits 0 and
  `IPreviewBundlePort.hasEntry` finds `index.html` in the output folder, with `revision` one higher than before and no
  `proxyPort`. A failing build, a missing `index.html` and a timeout fail it.
- `failed`: the process ended before or after it answered (an unexpected exit of a running dev server included), the
  port never answered, no port could be found, or the build failed. `phase` (the step that failed), `error` and the end
  of that step's output travel with it: `logs` holds the tail within `LOG_BYTES_KEPT` (64 KiB, ANSI sequences removed),
  and `logsCut` marks that earlier output was dropped. Each phase keeps its own log: the setup output is cleared when the dev server starts, and a single line over the cap keeps its end by bytes, on a character boundary. A failed session stays until a retry.
- `stopped`: no session, and it says why in `reason`: `not-started` for a folder with no session, `idle` after the idle stop,
  `shutdown` with the server (a start during shutdown answers it too) and `released` with its task folder (a start during
  release answers it too). `stop(folder, project, mode, task, reason)` ends the process, removes the session and
  publishes `stopped` with the reason; only the idle stop, the shutdown and `duringRelease` call it.
- `devPort(folder)` and `bundleDirectory(folder)` tell where a running preview is served from. `onChange(listener)`
  hears every change; a throwing listener is logged and the others still run.
- `LocalPreviewBundleAdapter` (`IPreviewBundlePort`) reads files of the output folder only: `/` and a path ending in `/`
  mean `index.html`, a path that leaves the folder or a directory without an index finds nothing, and the `etag` changes
  with the file.

## Stopping

- Stopping is resource cleanup, never an action of the user: when `PREVIEW_IDLE_TIMEOUT_MS` (a live setting, default 30
  minutes, `0` never) passes since the preview started running or since someone last asked (`OpenPreviewUseCase`, which
  the web panel does every minute while open), and when the server shuts down (`onModuleDestroy`). A panel that is open
  after a restart, or that hears `stopped`, opens the preview again. `onModuleDestroy` sets `isClosing` first, so no
  preview starts during shutdown whatever the module destroy order: `PreviewSessionsService.start` starts nothing and
  `StartPreviewUseCase` (so `preview.open` and `preview.retry`) refuses with "The server is shutting down."
- `ShellPreviewProcessAdapter` (`IPreviewProcessPort`) runs the command through a shell with `IChildSpawnerPort` (the leader of
  its own process group, registered with `IChildProcessRegistryPort`; `child-processes` skill), whose `terminate` ends it
  on `stop`: `SIGTERM` to the negative pid and to every descendant read from `ps` (pnpm 12 runs its script in a group of
  its own, so the bundler would outlive a package manager killed with `SIGKILL`), then `SIGKILL` after the grace period
  (`taskkill /T /F` on Windows). The registry also ends it when the application shuts down, after the sessions stopped,
  and when the server exits without running its shutdown hooks. A build runs through it too, with `port: 0`, which it
  ignores.

## Web channel

- Commands: `preview.open`, `preview.retry`, each `{ project, task?, mode? }`, `preview.rebuild { project, task? }`,
  `preview.targets { conversationId }` and `preview.ticket { requestId, project, task?, host }` (`host` is the hostname the page used to reach the server, with brackets for IPv6).
  They answer the requester with `preview.state`, `preview.refused { project, task?, mode?, reason }`,
  `preview.targets { conversationId, taskIds }` or `preview.ticket { requestId, project, task?, port, ticket }` (the answer echoes the command's `requestId`). `WebPreviewService` also broadcasts `preview.state { project, task?,
  mode, revision, configured, status }` plus the fields of the status (a union on `status`: `stopped` has `reason`, `starting` has `phase`,
  `running` an optional `proxyPort`, `failed` has `phase`, `error`, `logs` and `logsCut`) to every connection on each
  change, so a second browser and the idle stop stay in sync; `configured` is decided by the server from the recorded
  commands. `WebPreviewService` also subscribes to `IPreviewFocusNotifierPort` and broadcasts `preview.focus { conversationId, target }` when a preview is shown for a conversation, and to `IPreviewReloadNotifierPort` and broadcasts `preview.reload { project, task? }` when a direct-change run settles cleanly as `DONE` so open panels showing that target reload their page. The log line of `preview.open`, `preview.retry` and
  `preview.rebuild` is the type only. `WebPreviewService` also subscribes to `IProjectSettingsPort.onCommandsChange` and
  broadcasts `preview.commands { project }` whenever an agent or a template records the commands of a project (a save of
  the preview port does not count), so open panels of that project, its task folders included, open it again at once.
- `IssuePreviewTicketUseCase` issues a single-use ticket (valid 60 s, at most 64 pending) for the running dev preview's
  proxy, bound to the `host` of the command. The proxy exchanges the `__arc_ticket` query parameter once (`PREVIEW_TICKET_QUERY_PARAM` and `previewTicketUrl` in `packages/protocol/src/preview.ts`, used by the proxy and the web app alike) for an `HttpOnly` cookie named
  `__arc_preview_<proxy port>` (cookies ignore ports, so each proxy has its own name) and redirects without the ticket.
  It serves a request or upgrade only when its `Host` header is `<host>:<proxy port>` for the host the ticket or the
  cookie was granted for (a rebound DNS name gets `401`). The cookie carries `Max-Age` equal to the preview's idle
  timeout (a day when the idle stop is off), is chosen from the request that redeems the ticket, never from the client: `Sec-Fetch-Site: cross-site` (the iframe of the desktop app's `app://arc` page, whose cookies `Lax` would withhold) gives `SameSite=None; Secure; Partitioned` (the desktop host is `127.0.0.1`, where Chromium accepts `Secure` over plain HTTP; `Partitioned` keys the cookie to the top-level site `app://arc`), and any other value or no header, a top-level navigation included, gives `SameSite=Lax`. The session keeps its attributes when the cookie is re-issued. The cookie slides on every authenticated response, and a proxy keeps at most 32
  sessions, dropping the oldest. A request or upgrade without a valid cookie receives `401`.

## Web app

- `PreviewPanel` (`components/preview/`) sits between the chat and the squad panel of a conversation, toggled by a
  "Show preview" button of the app top bar, placed by the conversation page (not on narrow screens) and remembered under `arc.previewPanelOpen`.
  On a narrow window (`COMPACT_QUERY`) the same panel, with the same props, is the "Preview" section of the conversation (`/c/:conversationId/preview`, a link of the compact `ConversationNav`) and fills the height under the navigation. Once opened in a conversation view, one `PreviewPanel` stays mounted at a single tree position across both layouts and is `hidden` when another compact section shows or when the wide toggle is off (`active` is `previewVisible`, so closing the wide toggle and switching away from the compact Preview section both stop polling and let the preview go idle). A draft the panel hands over (`onDraft`) switches to the chat so the composer is in view. On a wide window the route opens the panel and replaces itself with the chat.
  Its select (`Preview project`) offers every project of the board and, after them, the tasks of the conversation whose
  folder exists (`usePreviewTasks`: `preview.targets` once on open and on every reconnection, then the lists the server pushes when a folder is created or released; `preview.focus` adds its task meanwhile, and a task folder reported `stopped` as `released` leaves the list at once). `TargetSelect`
  groups them as "Your app" (the projects) and "Changes in progress" (the task folders, listed as `<task id> <title>`),
  cuts a long name before the check mark and shows the full label (`<project> · <task id> <title>`) as the title. The choice is remembered per conversation (`arc.previewTarget.<conversationId>`,
  `<project>` or `<project>#<task id>`), and a remembered task folder that the server's list no longer has resolves to its project, which is remembered in its place (`resolveChoice`: the choice, else its project, else the conversation's own project, else "No app yet"; a task folder is judged only after the first list has arrived, which is what a reload with a folder released while the page was closed needs); without a remembered choice, it picks the conversation's own project from its
  board (a task's `projectName`, or a feature with a single project) or shows `"No app yet"` when the conversation has no
  project yet. On `preview.focus` for the active conversation, it selects the target and opens the panel (navigating to `previewPath` on a narrow window, or setting `previewOpen` on a wide window). The panel is
  fixed between 320 and 640 px (`clamp(320px, 38vw, 640px)`) by the wrapper `ConversationView` gives it on a wide window; `Shell` fills whatever its parent gives it.
- `usePreview(target, mode, active)` sends `preview.open` when the panel opens, whenever the target, the mode or the
  connection changes (a reconnection after a restart of the server included), and every minute (`PREVIEW_POLL_MS`); its
  event listener sends one more when its own target is reported `stopped` with reason `idle` while configured; `shutdown` waits for the reconnection and `released` is not opened again. It keeps the last `preview.state` of every target and
  mode, takes a `preview.refused` of its own target and mode as `refusal` until the next state arrives, increments
  `reloadCount` on a `preview.reload` of its own target (also while the panel is hidden, so it shows the saved version when it becomes visible) so both `ProxyPreview` (with a fresh ticket) and
  `TunnelPreview`/`TunnelFrame` remount the iframe, and offers `retry` (`preview.retry`) and `rebuild`; a `preview.commands` of its project opens the preview again at once. There is no start or stop button: a set-up preview is always open.
- `PreviewBody` renders every state but the running one, the same for both panels: checking ("Checking the preview…"
  until the first answer), not set up (`configured: false`: "This app isn't ready to preview yet" and "Ask to set up the
  preview", which hands `setUpPreviewPrompt(project)` to the composer of the conversation through `onDraft`), starting
  (a spinner: "Installing dependencies…" when `phase === 'setup'`, "Starting the preview…" while stopped, else "Starting the
  dev server…" or "Building the project…"), and failed (`FailureAlert`: "The app couldn't start.", the step that failed, the
  error, the whole log in a collapsible block with "Copy the log", "Try again" and "Request a fix", which hands
  `fixPreviewPrompt` to the composer: the project and task folder, the step, the error and the last 150 lines in a fenced
  block). A `refusal` shows above them as "The preview can't be shown right now." with the reason, and "Try again" when no state has arrived yet. The running state is the panel's own content.
- Running (`ProxyPreview`): an iframe of `http://<page hostname>:<proxyPort>/?__arc_ticket=<ticket>` (`previewTicketAddress`) with
  `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"` (the proxy is another origin by port, so it
  cannot reach the app, and the access token stays on the app origin), a reload button (requests a fresh ticket and
  remounts the iframe) and an "Open preview in a new tab" button (disabled only while its own opening is in flight), which on a phone is the way to see the app full screen.
  The ticket of the frame comes from `usePreviewTicket({ target, host, port, refresh, active })`, which asks again when the target, the proxy port or `refresh` (the reload count and the `preview.reload` count) changes, drops the ticket while the preview does not run, and returns `{ ticket, error, retry }`. A refusal or a timeout is `error`, which the panel shows as the refusal alert with "Try again" (`retry` asks again); an answer for an earlier target is ignored because each answer is keyed by the request it belongs to.
  `requestPreviewTicket` (`src/preview/request-preview-ticket.ts`, beside the tunnel client) sends the `preview.ticket` command with its own `requestId` and takes the answer that echoes it, so two callers never share a ticket; it gives up after 10 s, within the 60 s ticket life, or when its `AbortSignal` aborts. A refusal is answered at once: the `preview.refused` of a ticket request carries the command's `requestId` and the call rejects with `PreviewTicketRefusedError` holding the translated reason; a missing answer rejects with `PreviewTicketTimeoutError`, translated too.
  The new-tab button calls `openPreviewInNewTab` (`src/preview/open-preview-in-new-tab.ts`): it opens a blank window synchronously in the click (what popup blockers allow), asks for a fresh single-use ticket, and sets the window to the ticket address, so the opening browser redeems the ticket and gets its own session cookie (`Lax`, a top-level navigation). On a failure it closes the blank window and rejects, and the panel shows the reason as a toast. The desktop app denies the blank window (`window.open` returns `null`), so the helper opens the ticket address on its own and the navigation guard sends it to the system browser, which redeems it the same way. The access token is never in the address. The tunnel has no such button: its frame is relayed by the page, so the full-height Preview section is its full-screen view.
- The panel picks strictly by connection transport: `websocket` shows `ProxyPreview` (authenticated proxy iframe);
  `webrtc` shows `TunnelPreview`; `turn` shows "Preview needs a direct connection" and opens no preview channel.
- The proxy is plain HTTP, and a browser blocks an http iframe inside a page served over https (mixed content). Only for
  that constraint, `ProxyPreview` checks `location.protocol`: on an https page it shows "Preview over this connection
  needs the page to be opened over http, or a direct remote connection." and asks the server nothing. The choice between
  proxy and tunnel never looks at the hostname.

## Remote preview (web app)

- `TunnelPreview` asks `GET /preview-config` (`usePreviewOrigin`) which static preview origin shows previews; `null` or a
  failure shows why. It works in bundled mode and in dev mode behind the "Live reload" switch, each with its own state
  and `PreviewBody`. "Refresh preview" sends `preview.rebuild`; a new `revision` remounts the frame.
- A running preview mounts `TunnelFrame`, which calls `IServerConnection.openPreviewChannel` (only `WebRtcServerConnection`
  has it: an `arc-preview` data channel on the active `RTCPeerConnection`), builds a `PreviewTunnelClient` over it
  (`useTunnelPreview`) and shows two iframes of the dedicated preview origin (`origin`) with a per-mount `sessionId`:
  `/__arc/relay.html?parent=<app origin>&session=<sessionId>` (hidden) and, once it reports `relay.ready`,
  `/?__arc_session=<sessionId>` with `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`.
- `PreviewBridge` is the only listener of the preview's messages: it accepts a message only from the preview origin and
  from the relay frame (`relay.ready`, `request`, `cancel`) or the visible frame (`socket.*`), checks every field, and
  forwards to the tunnel. A preview cannot send web channel commands.
- The relay check: `classifyPath(stats)` in `webrtc-server-connection.ts` says `relay` when either end of the selected pair
  is a `relay` candidate and `unknown` for a `prflx` candidate with no address and no relay. `relay` ends the preview with
  the direct-connection notice; `unknown` is decided by a probe (`PreviewTunnelClient.probe`, 1 MiB from
  `/__arc/probe`, more than `PROBE_LIMIT_MS` = 1 s counts as relayed). The host refuses a relayed preview connection too,
  and a host refusal with status 403 shows the same notice.
- The scripts of the preview origin are plain files in `packages/web/public/preview/` (`boot`, `relay`, `sw`, `shim`),
  served by the nginx image of `Dockerfile.preview` (`captain-definition-preview`, configuration in `deploy/preview/`)
  with `Content-Security-Policy: frame-ancestors <PREVIEW_FRAME_ANCESTORS>` and `Service-Worker-Allowed: /` on `sw.js`:
  - `relay.js` reads and validates the `parent` query parameter as an `http:`/`https:` origin, passes requests to its
    parent page and answers to the worker.
  - `sw.js` routes each request of the origin (except `/__arc/*`) to the relay matching the client's session id
    (`__arc_session` query param, in-memory `clientId -> sessionId` map, or `client.register` messages from `shim.js`);
    a request whose session is unknown is answered `503` and reaches no relay. It inflates gzip with `DecompressionStream`, injects `shim.js` with `data-arc-parent` and `data-arc-session` into HTML,
    sets `frame-ancestors <parentOrigin>` on navigations, keeps files in the Cache API (a file with a content hash in
    its name is shared by every preview of the origin and served without asking; any other file revalidates by `ETag`
    and its entry is keyed by session, so one preview never reads the copy of another) and reads a request body from the request, never from a `Blob`.
  - `boot.js` registers the worker and loads the address again once; `shim.js` reads `data-arc-parent` (and registers
    `data-arc-session` with the worker) and replaces `window.WebSocket` for the page's own host with a socket tunnelled
    through the parent page.

## Preview connection (host side)

A remote browser loads a preview through an `arc-preview` binary data channel on its active WebRTC peer connection
(`packages/protocol/src/preview-frames.ts`: `type | request id | payload`).

- `RemoteClientTransportAdapter` accepts up to 16 `arc-preview` channels on an already-connected peer connection and
  hands each to `onPreviewConnection` via `RemotePreviewTransportAdapter` (`IPreviewTransportPort`). Closing a preview
  channel closes only that channel, leaving the peer and web channel open. `IRemotePeer.isRelayed()` reads the selected
  candidate pair of libdatachannel: `true` when either end is a `relay` candidate.
- `PreviewTunnelService` starts one `PreviewTunnelSession` per connection. The first frame (`target`: project, task?,
  mode) names the preview, which `PreviewTargetService` resolves; the session answers `ready` only when that preview runs.
  A connection that `isRelayed()` is refused (`error` 403, "Preview needs a direct connection") at the target and on
  every request. The session only ever reaches the folder of the resolved target and, in dev mode, its loopback port.
- Requests are `request`, `requestBody`, `requestEnd`; answers `response` (status, headers, `encoding` `identity` or
  `gzip`), `responseBody` in chunks of at most `PREVIEW_CHUNK_BYTES` (32 KB) and `responseEnd`. A path must start with a
  single `/` and hold no control character (`isSafeRequestPath`), otherwise `error` 400.
- Flow control: each side bounds the body bytes it has sent and not seen acknowledged to `PREVIEW_WINDOW_BYTES` (256 KB)
  for the whole connection (`PreviewSendWindow`), and acknowledges what it consumes in steps of 32 KB
  (`PreviewAckCounter`, `ack` frames with request id 0).
- Bundled mode serves the files of `IPreviewBundlePort.read` (`/` is `index.html`), `GET` and `HEAD` only, with an
  `etag` (an `If-None-Match` that matches gets 304) and gzip for text of 1 KB or more. Dev mode forwards each request
  of the tunnel through `IPreviewUpstreamPort` (`NodePreviewUpstreamAdapter`: `node:http` to `127.0.0.1:<port>`, `ws`
  for sockets) with its own `Host` and an uncompressed answer, and gzips text answers; a redirect to the dev server's
  address stays relative. The tunnel upstream serves only a session of the data channel and has no ticket or cookie.
  The WebSocket transport does not use it: `IPreviewProxyPort` (`NodePreviewProxyAdapter`, started by
  `PreviewSessionsService` when the dev server answers) listens on a port of its own and pipes bytes to the dev server,
  upgrades included. The adapter only forwards HTTP and WebSocket traffic and answers the restarting page; who may use
  the proxy is `PreviewProxyAccess` (`services/preview-proxy-access.ts`, one per proxy, tested without sockets): it
  issues tickets and redeems them into sessions (`redeem`), authenticates a request by its cookie and `Host`
  (`authenticate`) and formats the cookie, over two `CappedExpiringStore`s (`services/capped-expiring-store.ts`: a lifetime
  per value and a capacity that drops the expired, then the oldest).
- A page the dev server cannot serve (a restart of Vite, for one) never ends on a bare error. Both the proxy and the
  tunnel session answer a document request (`isDocumentRequest`: `Sec-Fetch-Dest` `document`, `iframe` or `frame`, else
  `Accept` with `text/html`, `GET` only; the service worker cannot read `Sec-Fetch-Dest`) with `503` and
  `RESTARTING_PAGE_HTML` ("Your app is restarting…", `utils/preview-restarting-page.util.ts`, the one owner of the
  page). Its inline script asks for its own address every second and reloads it once something other than `502`
  answers; after `RESTARTING_PAGE_LIMIT_MS` (60 s) it stops with "The app isn't answering. Check the preview panel."
  Every other request keeps a plain `502`.
- `/__arc/probe` answers 1 MiB of zeros from the host, which the web app times to tell a direct connection from a relay
  it could not detect.
- Dev-mode WebSockets (`socketOpen`, `socketOpened`, `socketMessage` with a text or binary byte first, `socketClose`),
  at most 16 per connection; at most 64 requests at once, request bodies up to 8 MiB.
- Every request counts as someone looking (`PreviewSessionsService.touch`), so a preview in use never stops as idle.

## Measured limits of the remote preview

- Over a direct connection a cold load of the bundled mode takes 0.3 s on good Wi-Fi (20 ms, 50 Mbit/s) and 1.3 s on 4G
  with gzip; the dev mode takes 0.5 s and 7 s with gzip, and 36 s without it on 4G, hence bundled as the default for
  remote devices. Hot reload takes about 80 ms on good Wi-Fi and 255 ms on 4G.
- Packet loss and reordering drive the slow cases, not bandwidth, since SCTP takes reordered packets for lost ones.
- Through the TURN relay (`TURN_MAX_BPS` 256 KiB/s) a dev load takes about 10 s raw, saturates the link and delays every
  message of the conversation by seconds, so the preview is off over the relay.
- `RTCDataChannel` messages up to 262 144 bytes work in Chromium and WebKit; a transfer paced only by `bufferedAmount`
  raises the ping of the shared connection from under 1 ms to about 25 ms, which the application window keeps small.
