---
name: preview
description: >
  Live preview of a project or of one of its task folders: the preview module (PreviewSessionsService, the
  IPreviewProcessPort, IPreviewNetworkPort and IPreviewBundlePort adapters, the start, get, stop and list use cases),
  the dev and bundled modes, the dev command and the build, readiness polling, one preview per folder and mode,
  stopping on request, on idle and on shutdown, the preview.* commands and events of the web channel, and the web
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
- `ShowPreviewUseCase.execute({ conversationId, project?, taskId?, timeoutMs?, signal? })` resolves the target, starts its dev preview, waits until it is running or fails (up to `SHOW_PREVIEW_TIMEOUT_MS`, 90 s, or until `signal` aborts), and emits `IPreviewFocusNotifierPort.notify` when running or still starting after timeout so open web pages of that conversation open the preview panel on that target.
- Previews of different folders run at once, each on its own port.

## Starting

- `StartPreviewUseCase.execute({ project, task?, mode?, setupCommand?, command?, buildCommand?, outputDir?, workingDir?, rebuild? })` resolves the
  target, saves any commands given as the project's settings with `recordedBy: 'user'` (`IProjectSettingsPort`, see the `projects` skill; `setupCommand: null` clears a saved setup command) and
  starts in `runFolder` (`join(target.folder, workingDir)` when `workingDir` is set). `mode` is `dev` when left out.
- When `setupCommand` is set (and not a `rebuild` on an already running bundled preview), `PreviewSessionsService` runs it first (`status: 'starting'`, `phase: 'setup'`) in `runFolder` before starting the dev server (`phase: 'start'`) or running the build (`phase: 'build'`). Concurrent starts sharing the same `runFolder` (such as `dev` and `bundled`) serialize on the active setup in that folder rather than spawning two installs at once.
- `dev` runs the project's `devCommand` and refuses without one ("This project has no dev command yet"): the server
  never guesses a package manager. `{port}` in the command is replaced by the port picked; `HOST=127.0.0.1`, `PORT`,
  `BROWSER=none` and `NO_COLOR` are set too. The web app template passes `--host 127.0.0.1 --port {port} --strictPort`.
  The dev server is reached only on `127.0.0.1` (`PREVIEW_HOST`): a command that binds another interface times out.
- `bundled` runs the project's `buildCommand` (refused without one) and serves the files it writes in `outputDir`
  (`dist` when none is set), relative to `runFolder`. A rebuild (`rebuild: true`, from `preview.rebuild`) runs the build
  again for a running bundled preview without re-running `setupCommand`.

## States (`PreviewSessionsService`)

- One session per folder and mode. `start` while one is `starting` or `running` returns it; after `failed` or `stopped`
  it starts a new process. A dev port comes from `IPreviewNetworkPort.findFreePort(preferredPort?)`, which tries the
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
- Dev: `starting` while the port is probed every 500 ms (`isListening`) for up to 60 s, then `running` with `url`
  `http://127.0.0.1:<port>`.
- Bundled: `starting` while the build runs (up to `BUILD_TIMEOUT_MS`, 10 minutes), `running` when it exits 0 and
  `IPreviewBundlePort.hasEntry` finds `index.html` in the output folder, with `revision` one higher than before and no
  `url`. A failing build, a missing `index.html` and a timeout fail it.
- `failed`: the process ended before or after it answered, the port never answered, no port could be found, or the
  build failed. `error` and the last 20 output lines (`logs`, ANSI sequences removed, 30 kept) travel with it.
- `stopped`: no session. `stop` ends the process, removes the session and publishes `stopped`.
- `devPort(folder)` and `bundleDirectory(folder)` tell where a running preview is served from. `onChange(listener)`
  hears every change; a throwing listener is logged and the others still run.
- `LocalPreviewBundleAdapter` (`IPreviewBundlePort`) reads files of the output folder only: `/` and a path ending in `/`
  mean `index.html`, a path that leaves the folder or a directory without an index finds nothing, and the `etag` changes
  with the file.

## Stopping

- On request (`StopPreviewUseCase`), when `PREVIEW_IDLE_TIMEOUT_MS` (a live setting, default 30 minutes, `0` never) passes
  since the preview started running or since someone last asked (`GetPreviewUseCase`, which the web panel does every
  minute while open), and when the server shuts down (`onModuleDestroy`).
- `ShellPreviewProcessAdapter` (`IPreviewProcessPort`) runs the command through a shell as the leader of its own process
  group (`detached`), so `SIGTERM` to the negative pid reaches the package manager and the bundler under it, then
  `SIGKILL` after 5 s. Every signal also goes to the groups its descendants started, read from `ps`: pnpm 12 runs its
  script in a group of its own, so the bundler would outlive a package manager killed with `SIGKILL`. A `process.once('exit')` handler sends `SIGKILL` to the group when the server dies without
  running its shutdown hooks. Without process groups (Windows) it signals the child only. A build runs through it too,
  with `port: 0`, which it ignores.

## Web channel

- Commands: `preview.get`, `preview.start`, `preview.stop`, each `{ project, task?, mode? }` (`start` also takes
  `setupCommand` including `null` to clear, `command`, `buildCommand`, `outputDir`, `workingDir`), `preview.rebuild { project, task? }` and `preview.targets { conversationId }`.
  They answer the requester with `preview.state`, `preview.refused { project, task?, mode?, reason }` or
  `preview.targets { conversationId, taskIds }`. `WebPreviewService` also broadcasts `preview.state { project, task?,
  mode, status, phase?, url?, revision, error?, logs?, setupCommand, devCommand, buildCommand, outputDir, workingDir, recordedBy }` to every connection on each
  change, so a second browser and the idle stop stay in sync. `WebPreviewService` also subscribes to `IPreviewFocusNotifierPort` and broadcasts `preview.focus { conversationId, target }` when a preview is shown for a conversation. The log line of `preview.start`, `preview.stop` and
  `preview.rebuild` is the type only, never the command text.
- A dev preview's URL is loopback, so only a page opened from this machine shows it directly.

## Web app

- `PreviewPanel` (`components/preview/`) sits between the chat and the squad panel of a conversation, toggled by a
  "Show preview" button of the conversation header (not on narrow screens) and remembered under `arc.previewPanelOpen`.
  Its select (`Preview project`) offers every project of the board and, after them, the tasks of the conversation whose
  folder exists (`usePreviewTasks`: `preview.targets` on open and whenever the board's tasks change), labelled
  `<project> · <task id> <title>`. The choice is remembered per conversation (`arc.previewTarget.<conversationId>`,
  `<project>` or `<project>#<task id>`); without a remembered choice, it picks the conversation's own project from its
  board (a task's `projectName`, or a feature with a single project) or shows `"No app yet"` when the conversation has no
  project yet. On `preview.focus` for the active conversation, the panel opens and selects the target. The panel is
  fixed between 320 and 640 px (`clamp(320px, 38vw, 640px)`).
- `usePreview(target, mode, active)` sends `preview.get` when the panel opens, whenever the target, the mode or the
  connection changes and every minute (`PREVIEW_POLL_MS`), keeps the last `preview.state` of every target and mode, and
  takes a `preview.refused` of its own target and mode as `refusal` until the next state arrives. `start`, `stop` and
  `rebuild` send the matching commands.
- Running: an iframe of the URL with `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"` (the dev server
  is another origin by port, so it cannot reach the app), a reload button (the iframe is remounted), an "Open preview in
  a new tab" link and "Stop preview". Starting shows a spinner ("Installing dependencies…" when `phase === 'setup'`, else "Starting the dev server…" or "Building the project…") and "Stop preview". Stopped and failed show who last changed the commands (`Last changed by …` from `recordedBy`), an optional "Setup command (optional)" field (clearing a saved value sends `setupCommand: null`), and the "Dev command" field (with `workingDir` in the hint when set), prefilled with the project's commands, with its `{port}` hint, and "Start preview", which sends changed commands only; failed also shows the error and the last log lines.
- `isLocalPage()` is true on `localhost`, `127.0.0.1` and `[::1]`. The panel picks by transport: a WebSocket page on
  this machine shows `LocalPreview` (the iframe above; the local web app sets no Content-Security-Policy, so no
  `frame-src` is needed there); a WebRTC connection shows `RemotePreview`; a relayed one (`turn`) shows "Preview needs a
  direct connection" and opens no preview connection; any other page says the preview opens on the computer that runs
  the server or over a direct remote connection.

## Remote preview (web app)

- `RemotePreview` asks `GET /preview-config` (`usePreviewHost`) which domain shows previews; `null` or a failure
  shows why. It works in bundled mode and in dev mode behind the "Live reload" switch, each with its own state and form:
  `BuildForm` (build command and output folder, "Build and start preview") or `CommandForm`. "Refresh preview" sends
  `preview.rebuild`; a new `revision` remounts the frame.
- A running preview mounts `RemoteFrame`, which calls `IServerConnection.openPreviewChannel` (only `WebRtcServerConnection`
  has it: a second `PeerChannel`, label `arc-preview`, never taking the TURN relay), builds a `PreviewTunnelClient` over it
  (`useRemotePreview`) and shows two iframes of a fresh subdomain `<random id>.<host>`: `/__arc/relay.html` (hidden) and,
  once it reports `relay.ready`, `/` with `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`.
- `PreviewBridge` is the only listener of the preview's messages: it accepts a message only from the preview origin and
  from the relay frame (`relay.ready`, `request`, `cancel`) or the visible frame (`socket.*`), checks every field, and
  forwards to the tunnel. A preview cannot send web channel commands.
- The relay check: `classifyPath(stats)` in `webrtc-server-connection.ts` says `relay` when either end of the selected pair
  is a `relay` candidate and `unknown` for a `prflx` candidate with no address and no relay. `relay` ends the preview with
  the direct-connection notice; `unknown` is decided by a probe (`PreviewTunnelClient.probe`, 1 MiB from
  `/__arc/probe`, more than `PROBE_LIMIT_MS` = 1 s counts as relayed). The host refuses a relayed preview connection too,
  and a host refusal with status 403 shows the same notice. A preview that cannot find a direct path in 8 s does the
  same, and the preview never uses TURN.
- The scripts of the preview origin are plain files in `packages/web/public/preview/` (`boot`, `relay`, `sw`, `shim`),
  served by the p2p-server on preview subdomains with `__ARC_APP_ORIGIN__` replaced by `P2P_APP_ORIGIN`:
  - `sw.js` answers every request of the origin (except `/__arc/*`) through a fresh `MessageChannel` to the relay page
    (the last visible client of `clients.matchAll()`, skipping one that does not acknowledge within 1.5 s), inflates gzip
    with `DecompressionStream`, injects the shim into HTML, adds `frame-ancestors` to navigations, keeps files with an
    `ETag` in the Cache API (a file with a content hash in its name is served without asking) and reads a request body
    from the request, never from a `Blob`, which throws in WebKit.
  - `relay.js` passes requests to its parent page and answers to the worker; `boot.js` registers the worker and loads
    the address again once; `shim.js` replaces `window.WebSocket` for the page's own host with a socket tunnelled through
    the parent page.

## Preview connection (host side)

A remote browser loads a preview through a second WebRTC connection to this host, apart from the web channel's, with a data
channel `arc-preview` that carries binary frames (`packages/protocol/src/preview-frames.ts`: `type | request id | payload`).

- The remote module accepts the channel on the same signaling sessions as `arc` (same access token proof, same pinned
  certificate): `RemoteClientTransportAdapter` hands an `arc-preview` channel to `onPreviewConnection`, and
  `RemotePreviewTransportAdapter` exposes it as `IPreviewTransportPort`. `IRemotePeer.isRelayed()` reads the selected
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
  `etag` (an `If-None-Match` that matches gets 304) and gzip for text of 1 KB or more. Dev mode forwards through
  `IPreviewUpstreamPort` (`NodePreviewUpstreamAdapter`: `node:http` to `127.0.0.1:<port>`, `ws` for sockets) with its own
  `Host` and an uncompressed answer, and gzips text answers; a redirect to the dev server's address stays relative.
- `/__arc/probe` answers 1 MiB of zeros from the host, which the web app times to tell a direct connection from a relay
  it could not detect.
- Dev-mode WebSockets (`socketOpen`, `socketOpened`, `socketMessage` with a text or binary byte first, `socketClose`),
  at most 16 per connection; at most 64 requests at once, request bodies up to 8 MiB.
- Every request counts as someone looking (`PreviewSessionsService.touch`), so a preview in use never stops as idle.
