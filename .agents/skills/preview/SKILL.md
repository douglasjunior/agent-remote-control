---
name: preview
description: >
  Live preview of a project or of one of its task folders: the preview module (PreviewRunsService and PreviewRun, the
  IPreviewProcessPort, IPreviewNetworkPort and IPreviewBundlePort adapters, the open, start, show and list use cases),
  the project's preview (setup steps and services, several web services as several previews, dependencies, ports),
  the variables each service's processes receive and the masking of their values in every output,
  the dev and bundled modes, readiness polling, one run per folder and mode, keeping a set-up preview open, stopping on
  idle, on a new recording and on shutdown, the preview.* commands and events of the web channel, and the web preview
  panel with its target and preview selects and iframe. Use when working with the dev servers or the builds of a
  project, their ports, the preview panel, or the preview of a task folder.
---

# Preview

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: how a setup step, a service or a build starts or stops,
> the variables its processes receive and their masking, the states, the commands and events, the idle rule or the panel. A refactor that keeps the described behaviour leaves it
> alone.

`packages/server/src/modules/preview/` runs the services or the builds of a folder on this machine so the web app can
show them in a browser beside the chat. The folder is a project folder, or the task folder of a task of a conversation.

## The project's preview

What runs is the `ProjectPreview` the project recorded (`IProjectPreviewPort`, see the `projects` skill): `setup` steps
(`{ name, command, directory }`) run in order, each to its end, and `services` (`{ name, command, directory, web,
dependsOn, cleanupCommand, prepareCommand, buildCommand, outputDir }`) run in the foreground while the preview lives. Every `web` service is
a preview a person can open (`previewChoices`: the web services as `{ name, bundled }`, `bundled` telling whether it has a `buildCommand`, the same list in both modes); opening
one starts it with the services it depends on (`startOrder`), and a service two opened previews need runs once. The
server never guesses a package manager: the Tech Lead (`project_set_preview`) and templates record a preview, and a
person edits only its commands, from the panel. A monorepo with a backend, two fronts and a database in Docker is one preview with four
services: `db` (`docker compose -p $ARC_PREVIEW_NAME run --rm --no-deps -p 127.0.0.1:{port}:5432 db`), `api` (`{port}`, depends on `db`, its migrations as its
`prepareCommand`) and the two fronts (`web`, `{port}`, depend on `api`). Every command runs as a command line of the
user's shell, with their functions and aliases (`IChildSpawnerPort`, see the `child-processes` skill).

## Targets

- A command names a `project` and, for a task folder, `task: { conversationId, taskId }`. `PreviewTargetService.resolve`
  turns it into a folder and never accepts a path: an unknown project is refused; a task must be a `task` on the board of
  the conversation (`IArtifactsPort`) whose `projectName` is the project, and its folder must exist
  (`ITaskFoldersPort.exists`, the folder `resolvePath(conversationId, taskId)`), otherwise it is refused with "Unknown
  task" or "has no folder yet". A task folder mirrors its project, so the project's preview runs in it unchanged.
- `PreviewTargetService.resolveTask(conversationId, taskId)` resolves a task of the conversation to its project and task folder without requiring the caller to name the project.
- `ListPreviewTasksUseCase` answers `preview.targets` with the ids of the conversation's tasks whose folder exists.
- The preview the person looks at is kept per conversation and project (task folders share the project's) by `IPreviewChoicePort` (`all`, `get`, `save`, `onChange`; `SqlitePreviewChoiceAdapter` over the `preview_choice` table, which has no foreign key to `conversation`, as the other per-conversation tables of the orchestrator, because a conversation of any channel keeps choices). `save` tells the listeners only when the stored service changes. `ChoosePreviewUseCase` keeps what the person picked in the panel when the project exists and offers the service in dev (`preview.unknownProject`, `preview.unknownService` otherwise); `ListPreviewChoicesUseCase` reads a conversation's choices.
- The workspace module owns the news of task folders: `GitTaskFoldersAdapter` calls `ITaskFoldersChangeNotifierPort.notify({ conversationId, taskId, change })`
  with `created` when a folder appears (not when an existing one is completed) and `released` when a release removed one
  that existed (not when it kept it). `ReleaseTaskFoldersUseCase` runs `ITaskFoldersPort.release` inside
  `IPreviewReleasePort.duringRelease` (`PreviewRunsService`): while a folder's release runs, new previews in it are
  blocked (`open`, `start` and `show` refuse with `PREVIEW_RELEASING_ERROR`; `PreviewRunsService.start` returns
  `stopped` with reason `released`) and its dev and bundled runs are stopped (as `idle`, a stop panels reopen)
  and awaited before `release` deletes the folder. `duringRelease` returns the work's result
  (`{ released: boolean }`) and decides the outcome once the block ends: the stopped runs are published again as
  `stopped` with `released` when the folder was removed, and as `idle` when it stayed (uncommitted work, a git refusal,
  a missing repository) or the work failed, which makes their panels open the previews again. `WebPreviewService` broadcasts `preview.targets` for the conversation on either change.
- `ShowPreviewUseCase.execute({ conversationId, project?, taskId?, service?, signal? })` resolves the target,
  starts the dev preview of `service` (left out, the conversation's stored choice for the project while the project still offers it, else the first web service; a named one the project does not offer is refused
  with the list; a named one becomes the conversation's stored choice once validated, before the preview starts, so a start that fails still leaves it chosen; a stored choice the recorded preview does not offer stays stored, unused, until it is offered again) as a retry, so what failed starts again after the agent fixed it, waits until that service runs or a setup step or a service it needs fails (up to
  `SHOW_PREVIEW_TIMEOUT_MS`, 30 s in `constants/preview-limits.constant.ts`, well under the 60 s an agent CLI waits for
  a tool; a setup step that is not done counts as starting even under a service that runs, so a setup run again is
  waited for, or until `signal` aborts), and emits `IPreviewFocusNotifierPort.notify({ conversationId, project, task?,
  service })` when running or still starting after the timeout, so open web pages of that conversation open the panel
  on that preview. Still starting answers `starting: { progress }`: the setup step that is not done, else the first
  dependency of the service that does not run yet, else the service itself, with its phase; the agent shows it again to
  keep waiting. A failure answers `Setup step "<step>": <error>` or `Service
  "<name>": <error>` with that output; a project without a preview answers that its setup steps and services are recorded
  with `project_set_preview` before it can be shown.
- Previews of different folders run at once, each on its own port.

## Starting

- `OpenPreviewUseCase.execute({ project, task?, mode?, service? })` is what the panel calls (`preview.open`): the server
  owns "open". A project that has recorded a preview always has the opened service and what it needs starting or
  running, so what stopped starts again through `StartPreviewUseCase`; a failed service stays failed until a retry; a
  project without a preview answers `stopped` with `configured: false` and no previews. Asking counts as someone looking
  (`touch`).
- `StartPreviewUseCase.execute({ project, task?, mode?, service?, action })` resolves the target and calls
  `PreviewRunsService.start` with the recorded preview; `action` is `open` (start what is missing), `retry` (also start
  again what failed) or `rebuild` (build a running bundled service again). A project with no web service
  is refused with "This app isn't ready to preview yet. Ask in the chat to set up the preview." and a service the
  project does not offer with `preview.unknownService`. In `bundled`, a service without a `buildCommand` starts nothing:
  `open` and `retry` answer the state with the `previews`, so a panel that asked before knowing them opens it in `dev`,
  and `rebuild` is refused with `preview.noBuildCommand`. `mode` is `dev` when left out. A project folder's dev preview
  passes the ports its services had last (`IProjectPreviewPort.ports`) and saves the port of a service that got another
  (`savePort`, logged when it fails); a task folder takes free ports, so it never collides with the project folder.
- Commands run through a shell in their `directory` (the folder when `null`). `{port}` is replaced by the port the
  service is given and `{port:<name>}` by the port of a service it depends on (`withPorts`); the process also gets
  `PORT`, `HOST=127.0.0.1`, `BROWSER=none`, `NO_COLOR`, `ARC_PORT_<NAME>` for each dependency with a port
  (`servicePortVariable`) and `ARC_PREVIEW_NAME` (`previewName(folder)`: `arc-`, the folder's name and a hash of its
  path), the same name on every run of a folder and another for each task folder, which the commands give a compose
  project, a container or a database so the previews of two folders keep apart. Every process, a setup step and a
  build included, gets it (`PreviewProcessOptions.folder`). A service without `{port}` gets no `PORT`. A service is reached only on `127.0.0.1`
  (`PREVIEW_HOST`): one that binds another interface times out. A front reaches its backend through its own dev server
  proxy pointed at `{port:api}`.
- The variables of the project's services (see the `projects` skill) reach every process a service runs: `cleanupCommand`,
  `prepareCommand`, `command` and, in `bundled`, `buildCommand`. They are `PreviewProcessOptions.variables`, required (a setup
  step passes `{}`, so setup steps get none), and `ShellPreviewProcessAdapter` merges them into the child environment
  over the user's shell environment and under ARC's own variables, which a key can never take (reserved keys). A key
  without a value is not in the set. A task folder uses the values of its project. An assignment written in the command
  itself still wins (shell semantics). A process that cannot start fails with only its error code (`code` when it is a
  string, `UNKNOWN` otherwise), never the error text: in `preview.startFailed` and everything derived from it (the
  `[Preview Failed]` line, the state error `ShowPreviewUseCase` answers, `[Agent Request Failed]`), in the `errorText` that
  `runToEnd` writes to the log and in the output of the adapter's `error` event. The port allocation use of
  `preview.startFailed` involves no variables and keeps its detail.
- `bundled` runs only the opened web service's `buildCommand` (its dependencies are not started) and serves the files
  it writes in `outputDir`, relative to its `directory` (`dist` when none is set). The build is `buildBundle`
  (`bundle-build.ts`); a bundled service without a `buildCommand` fails in `build` with `preview.noBuildCommand`.

## Runs (`PreviewRunsService`, `PreviewRun`)

- One `PreviewRun` per folder and mode, created by the first `start` and kept until it stops; a `start` whose recorded
  preview differs from a run of the folder (`isDeepStrictEqual`) stops the runs of both modes as `changed` and creates
  another, so the runs that share a setup share a definition (the variables are never part of that definition, so a
  change of variables never stops a run as `changed`). A run that replaces a stopped one waits for its end
  (`previousEnded`, from the `endings` of `PreviewRunsService`, where each end includes the end it followed and always
  resolves, a failure to end being logged) before
  its setup and services start, so the old processes have let go of the ports; `duringRelease` waits for those ends
  too before the folder is released. `state(folder, project,
  mode, task?)` answers `PreviewState { folder, project, task?, mode, run }`, where `run` is a `PreviewRunState`:
  `stopped` with `reason`, or `active` with `setup`, one `PreviewSetupStepState` per step (`waiting`, `running`, `done`
  or `failed` with `error` and the coded fields), and `services`, one `PreviewServiceState` per opened service, each with
  its `name`, `web`, `dependsOn` and `phases`, the phases it goes through in order (`cleanup` with a `cleanupCommand`,
  `prepare` with a `prepareCommand`, then `start`, in dev; `build` in bundled): `waiting` for the setup or its dependencies, `starting` in a
  `phase`, `running` with `revision` and, for a dev web service, its `proxyPort`, or `failed` in a `phase` with `error`
  and the coded fields. An active state also carries `dependenciesChanged: true` once the manifests or lockfiles differ
  from what its finished setup read. `setupProgress(run)` (protocol) says whether the setup runs, failed or is done. No state carries
  output: it is read through `PreviewOutputService` (below).
- Variables: `PreviewVariablesService` owns them per project: the in-memory snapshot of every stored value, hidden
  services included (loaded once from `IProjectVariablesPort`, the starts that arrive meanwhile sharing the read:
  `load`), the numbered reads (`refresh`: a stale read never overwrites a newer snapshot), the project's `OutputMasker`
  (`maskerOf`) and the variables a service's processes receive (`of`: only values that `hasValue`). `refresh` tells
  whether the masked texts changed. `PreviewRunsService` only asks it: `start` loads the project before its first
  start and hands each run `of` and `maskerOf`.
  `PreviewVariablesChangesService` (mirroring `PreviewChangesService`) listens to `IProjectVariablesPort.onChange`, which
  carries the project and never values, and calls `PreviewRunsService.applyVariables(project)`: it refreshes the
  snapshot and the masker, then, on every run of the project (the project folder and its task folders), masks the kept
  output again when the refresh says the masked texts changed and calls `PreviewRun.applyVariables`. Each `ServiceRun` records the variables its current start passed, and only a service
  whose passed set (the keys with a value) differs from that record relaunches, through the path of a retry: a service
  `waiting`, `starting` in any phase or `running` relaunches, a `failed` one stays failed until a retry, the others keep
  running. In `bundled` a service that is building or running is built again and a failed one stays failed. A service run with no record yet
  (not started) is left alone, since it reads the fresh values when it starts. Adding a key without a value changes
  nothing passed and restarts nothing. `PreviewVariablesChangesService` logs a failed apply as
  `preview_variables_apply_failed: <project>` with the error code only, never a value.
- Setup (`PreviewSetup`, which a `PreviewRun` owns, while the run keeps the services): the steps of a folder run once
  per run, before any service, each through `runToEnd` (`run-to-end.ts`, which a build uses too). Each run of the steps
  is a `SetupProgress` (`setup-progress.ts`): the status, the failure and the `OutputLog` of each step, with listeners
  for both. `coordinateSetup(folder, progress, setup)` lets one setup of a folder run at a time (`SharedSetupRun`): a run
  that asks while another runs follows that run's progress and outcome, and one whose shared setup was cut short
  (`stopped`) runs its own with a new progress; so does a rerun for changed manifests and a restart. Following a new
  progress resets the readers of every step. A step that ends with a code, by a signal, cannot start, or passes
  `STEP_TIMEOUT_MS` (10 minutes) fails at that step, the later ones stay `waiting`, and its services keep waiting until
  a retry, which runs the setup again and every service after it.
- Services: a `ServiceRun` (`service-run.ts`) holds each one's state, logs, process, port and proxy, and the `ServiceRun`s of
  its dependencies (none in `bundled`), which `PreviewRun` registers in `startOrder`. In dev, a service with a
  `cleanupCommand` is first `starting` in `phase` `cleanup` while it runs through `runToEnd` in the service's directory,
  with no port, on every start and before its dependencies are awaited, so what a run that ended without its own
  cleanup left (the container of a server that crashed) is cleared before anything starts; a code, a signal or
  `STEP_TIMEOUT_MS` fails the service in that phase (`preview.cleanupStoppedWithCode`, `preview.cleanupStopped`,
  `preview.cleanupTimedOut`); a cleanup that ended leaves it `waiting` for its dependencies. Each starts once its dependencies are ready; a dependency that fails fails it with
  `preview.dependencyFailed` naming the dependency. A service with a `prepareCommand` is then `starting` in `phase` `prepare` while it runs
  through `runToEnd` in the service's directory, with `{port:<name>}` and `ARC_PORT_<NAME>` of its dependencies, on
  every start; a code, a signal or `STEP_TIMEOUT_MS` fails the service in that phase (`preview.prepareStoppedWithCode`,
  `preview.prepareStopped`, `preview.prepareTimedOut`) and its process never starts. Its output opens the service's
  log. A port comes from `IPreviewNetworkPort.findFreePort(preferred)`: a service that starts again
  tries the port it had, since its dependents were given that port; a first start tries the project's saved port.
  Readiness is polled every 500 ms (`isListening`) on `{port}` for up to `START_TIMEOUT_MS` (60 s); a service without
  `{port}` is ready once started, so a service that listens, a database included, takes `{port}`. A dev web service then gets an authenticated
  HTTP/WebSocket reverse proxy (`IPreviewProxyPort`, `NodePreviewProxyAdapter` binding the `HOST` the server was
  started with; a project folder prefers `port + 1`). A service that stops (before or after it is ready), never
  answers, cannot get a port or a process, or whose proxy fails, fails alone: the other services keep running.
- A build that exits 0 and writes `index.html` (`IPreviewBundlePort.hasEntry`) makes the bundled service `running` with
  `revision` one higher; a code, a signal, a missing page and a timeout fail it.
- Starting a service again (`launch`) sets it `waiting` with an empty log at once, before the earlier process has
  ended, so nobody reads the failure it had. Every start of a service bumps its generation, so the callbacks of an earlier start (an exit, a port, a proxy, a
  build) change nothing; `stop` ends the run, so nothing that ends after it changes it either.
- Each setup step and each phase of a service keeps its own `OutputLog` (`output-log.ts`): the end of its output within
  `LOG_BYTES_KEPT` (64 KiB, ANSI sequences, trailing blanks and empty lines removed), `cut` when earlier output was
  dropped; a single line over the cap keeps its end by bytes, on a character boundary. A line is kept once its newline
  arrives, the process ends (`end`, which `runToEnd` and a service's exit call) or it passes `PENDING_LINE_BYTES` (4 KiB),
  so a line that arrives in pieces stays whole, and of a line a carriage return rewrote only what was written last.
  `onEvent` hears `append` with the kept lines and `reset` on `clear`. The project's `OutputMasker`, which `PreviewRunsService` passes
  through `PreviewRunDependencies.masker`, the `PreviewSetup` options and the `ServiceRun` constructor to each log, masks in `keep()`, after `cleanLine` and before
  the per-line byte cap, every stored value of the project, those of hidden services included, as a substring, longest
  value first, with `•••`. A value, or each trimmed line of a multi-line value, is masked when its trimmed text has more
  than 4 characters (UTF-16 code units), so `1`, `on` or `true` stay readable; the masked text is the trimmed value or
  line. When the masked texts change the kept lines are masked again and readers get a `reset`. A value split by the 4 KiB
  pending-line flush may escape the mask. The web log, `preview_show` failure output and "Request a fix" all carry masked
  text. Starting a service again clears every phase; a
  build clears `build`.
- Output readers: `PreviewOutputService` (`preview-output.service.ts`) keeps, by folder and mode, the run that holds
  the output and its readers by source. `PreviewRunsService` attaches each run as it creates it (every reader starts
  over with what the new run holds) and detaches it as it stops it; the run's `onOutput` is published, and only the
  attached run's changes reach readers, so what a stopping run still writes is not news. `watch(folder, mode, source,
  listener)` (`source` a `PreviewOutputSource`: `{ kind: 'setup', step }` or `{ kind: 'service', service, phase }`)
  gives the listener a `reset` with what the source holds (empty with no run or no such source), then each `append`,
  and a `reset` with what it holds whenever it starts over: a new run of the folder and mode, a new setup progress, a
  service started again. `snapshot(folder, mode, source)` answers what it holds now; `ShowPreviewUseCase` answers a
  failure with the output of the step or phase that failed. A service keeps a log for each phase
  (`Record<PreviewServicePhase, OutputLog>`); `PreviewRun.output` answers only the phases it goes through in its mode.
  `WatchPreviewOutputUseCase` resolves the target and refuses (`preview.unknownOutput`) a source the recorded preview
  does not have in that mode: a setup step it lacks, `cleanup` or `prepare` of a service without that command, `build`
  in dev or of a service that shows no page, and `cleanup`, `prepare` or `start` in bundled. Reading counts as nobody looking.
- Dependencies that change: a dev run with setup steps fingerprints the manifests and lockfiles
  (`DEPENDENCY_MANIFEST_FILES`) of the folder and of each step's directory (`IFileFingerprintPort`, the workspace
  module's) before and after its setup, runs the setup again when they changed meanwhile (at most
  `SETUP_RERUNS_FOR_CHANGES` times, so a setup that rewrites them every run goes on with what it wrote last), and keeps
  what it read once done. Nothing watches them while the run lives: an agent that adds a dependency installs it, and the
  bundler takes it in. Every `open` (the panel asks every minute) compares them with what the finished setup read and
  says so in the state (`dependenciesChanged: true`), installing nothing. A retry (a `preview_show`, "Try again" or the
  panel's "Update dependencies"; `PreviewRunsService.start` awaits it) that finds them changed, as after a pull or a
  merge that no install followed, runs the setup again while the services that run keep running (an install with
  nothing to do is quick), and once it ends well starts again every service that failed, before it or while it ran; a
  failed setup runs again with every service after it. `PreviewSetup.restartIfDependenciesChanged` compares and restarts
  at once, and running the setup again forgets what it read, so of two retries that overlap only the first runs it, and
  an `open` check that a retry overtook tells nothing; a retry that finds nothing changed clears the flag. A run stopped
  during a retry answers its stop reason. A bundled run keeps no fingerprint.
- `servicePort(folder, service)` (a running web service only: a page is all a browser may reach),
  `bundleDirectory(folder, service)` and `issueProxyTicket(folder, service, host)` tell where a running service is
  served from. `onChange(listener)` hears every change of a run that has not stopped; a
  throwing listener is logged and the others still run.
- `LocalPreviewBundleAdapter` (`IPreviewBundlePort`) reads files of the output folder only: `/` and a path ending in `/`
  mean `index.html`, a path that leaves the folder or a directory without an index finds nothing, and the `etag` changes
  with the file.

## Stopping

- Stopping is resource cleanup, never an action of the user: when `PREVIEW_IDLE_TIMEOUT_MS` (a live setting, default 30
  minutes, `0` never) passes since the run was opened, a service of it became ready or someone last asked (`OpenPreviewUseCase`,
  which the web panel does every minute while open, or a request through the tunnel or a ticket), when the project's
  preview is recorded again, by an agent or with the commands a person edited (`PreviewChangesService` listens to `IProjectPreviewPort.onChange` and calls
  `stopProject`, which stops the project's runs, its task folders included, as `changed`), and when the server shuts
  down (`onModuleDestroy`, which also waits for the runs already ending). `stop(folder, mode, reason)` removes the run, publishes `stopped` with the reason at once
  and awaits its processes. A panel that is open after a restart, or that hears `stopped` as `idle` or
  `preview.changed`, opens the preview again. `onModuleDestroy` sets `isClosing` first, so no preview starts during
  shutdown whatever the module destroy order: `PreviewRunsService.start` starts nothing and `StartPreviewUseCase` (so
  `preview.open` and `preview.retry`) refuses with "The server is shutting down."
- `ShellPreviewProcessAdapter` (`IPreviewProcessPort`) runs the command through a shell with `IChildSpawnerPort` (the leader of
  its own process group, registered with `IChildProcessRegistryPort`; `child-processes` skill), whose `terminate` ends it
  on `stop`: `SIGTERM` to the negative pid and to every descendant read from `ps` (pnpm 12 runs its script in a group of
  its own, so the bundler would outlive a package manager killed with `SIGKILL`), then `SIGKILL` after the grace period
  (`taskkill /T /F` on Windows). The registry also ends it when the application shuts down, after the sessions stopped,
  and when the server exits without running its shutdown hooks. A setup step and a build run through it too, with
  `port: null`. It merges `PreviewProcessOptions.variables` into the child environment under ARC's own variables.

## Web channel

- Commands: `preview.open` and `preview.retry`, each `{ project, task?, mode?, service? }`, `preview.rebuild { project,
  task?, service }`, `preview.targets { conversationId }`, `preview.choose { conversationId, project, service }`, `preview.choices { conversationId }` and `preview.ticket { requestId, project, task?, service, host }`
  (`host` is the hostname the page used to reach the server, with brackets for IPv6). They answer the requester with
  `preview.state`, `preview.refused { requestId?, project, task?, mode?, service?, reason, code?, params? }`,
  `preview.targets { conversationId, taskIds }`, `preview.choices { conversationId, choices }` (the previews chosen by project) or `preview.ticket { requestId, project, task?, service, port, ticket }`
  (the answer echoes the command's `requestId`). `preview.output.watch { watchId, project, task?, mode, source }` starts a
  reading of output for the connection and `preview.output.unwatch { watchId }` ends it (`WebPreviewOutputService`, which
  the handler also closes with the connection): at most `MAX_PREVIEW_OUTPUT_WATCHES` (4) per connection, a repeated
  `watchId` replacing its reading, a refusal as `preview.output.refused { watchId, reason, code?, params? }`
  (`preview.tooManyWatches`, `preview.unknownOutput`, the target's refusals). What a reading hears gathers for
  `PREVIEW_OUTPUT_FLUSH_MS` (250 ms) and goes out as one `preview.output { watchId, reset, lines, cut }`; past
  `PREVIEW_OUTPUT_EVENT_BYTES` (32 KiB) the event becomes a `reset` with the end of it and `cut`. `WebPreviewService` also broadcasts `preview.state { project, task?,
  mode, configured, previews, state }` to every connection on each change, so a second browser and the idle stop stay in
  sync; `previews` and `configured` come from the recorded preview (`previewChoices`). A `preview.choose` is refused to the requester with `preview.refused` and is otherwise stored (an unknown conversation is answered by the handler's `error`); the new `preview.choices` goes to every connection whenever a choice of that conversation changes, whoever made it. It subscribes to
  `IPreviewFocusNotifierPort` and broadcasts `preview.focus { conversationId, target, service }` when a preview is shown
  for a conversation, to `IPreviewReloadNotifierPort` and broadcasts `preview.reload { project, task? }` when a
  direct-change run settles cleanly as `DONE`, and to `IProjectPreviewPort.onChange` and broadcasts `preview.changed {
  project, previews }` when an agent, a template or an edit of the commands records the preview of a project (a saved port does not count), so open panels
  of that project, its task folders included, open it again at once. The log line of `preview.open`, `preview.retry`
  and `preview.rebuild` is the type only.
- `IssuePreviewTicketUseCase` issues a single-use ticket (valid 60 s, at most 64 pending) for the proxy of a running dev
  web service, bound to the `host` of the command. The proxy exchanges the `__arc_ticket` query parameter once (`PREVIEW_TICKET_QUERY_PARAM` and `previewTicketUrl` in `packages/protocol/src/preview.ts`, used by the proxy and the web app alike) for an `HttpOnly` cookie named
  `__arc_preview_<proxy port>` (cookies ignore ports, so each proxy has its own name) and redirects without the
  ticket, to the rest of the address as written (`withoutQueryParam`), always a path of its own origin (a single leading
  `/`, so no `//host` or `/\host`). `previewTicketUrl(origin, ticket, path)` appends the ticket as the last query
  parameter of `path`, before its hash.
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
  project yet. On `preview.focus` for the active conversation, it selects the target (the preview it names
  comes as a `preview.choices`) and opens the panel (navigating to `previewPath` on a narrow window, or `open` of
  `useSidePanels` on a wide window). Beside the target select, `ServiceSelect` (`Preview app`) lists the previews of a
  project that offers more than one, whatever the mode; `marksLive` writes "Live reload" under the ones without a build.
  The lists of both selects open below the triggers and are as wide as their names need. The width of the panel is the wrapper's that `ConversationView` gives it on a wide
  window (`references/team-presentation.md` of the `web-app` skill); `Shell` fills whatever its parent gives it.
- `PreviewBar` (`preview-bar.tsx`) is the header of both transports, laid out by its own width (`@container`): the
  selects and, while the shown service runs, Back, "Reload the page" and the editable "Page address" (Enter loads the
  typed path, Escape and leaving the field drop it; of a whole address only the path counts, `typedPath`), on a row of
  their own in a narrow panel; then `PreviewMenu` ("More preview options"), with
  "Preview commands" and "Variables" once the target's project is `configured`, and the items of the transport
  (`menuItems`), which "Live reload" needs before the server answers for the other mode. A project is configured when
  it offers `previews`, which belong to the project and stay while the state of another mode is on its way.
- `usePreviewPage(preview, origin)` holds the page the frame shows: its `path`, `canGoBack` and `loads`, a count that
  changes when the frame must load `path` again (`goTo`, `reload`). It hears `page.at` of the page script (see
  "Preview connection") from the frame's window and the preview's `origin` alone, and asks for `back` with
  `PREVIEW_PAGE_BACK_MESSAGE`. `preview` names the target and service: another one starts at `/`, and the same one keeps
  its address through a reload, a new ticket, a new revision and a change of mode. `PageFrame` loads the address it is mounted with and
  ignores later ones, since the page moves by itself and a changed `src` would load it again. Reload and a typed address
  mount a new frame, which works whatever the page is, so they start its history over and Back is disabled. A page that
  does not run the script (a JSON or PDF answer, a policy that blocks it) reports nothing: the bar keeps the address
  before it, which is what reload and the new tab open.
- `usePreview(conversationId, target, preferred, active)` shows the preview in the `preferred` mode, or in `dev` when the
  shown one has no build (`liveOnly`, from which `mode` derives), and sends `preview.open` when the panel opens, whenever the target, the
  mode, the requested preview or the connection changes (a reconnection after a restart of the server included), and
  every minute (`PREVIEW_POLL_MS`); its event listener sends one more when its own target is reported `stopped` with
  reason `idle` or `changed` while configured, and when a `preview.changed` names its project, each after the
  render the event causes, so a service that gained or lost its build opens in its new mode only; `shutdown` waits for
  the reconnection and `released` is not opened again. Which preview it asks for is `usePreviewChoice`
  (`use-preview-choice.ts`): the one the server keeps for the conversation and project: it sends `preview.choices` when the connection opens (a
  reconnection included) and takes each `preview.choices` of its conversation (the server sends one whenever a choice changes, a `preview_show` of an agent included, so a `preview.focus` needs no handling here); `selectService` sends
  `preview.choose`. It also holds the `previews` each project offers, from every `preview.state` and `preview.changed`
  of it, selected or not. The choice is asked for while the project offers it (`requestedPreview`, a pure function). A `preview.unknownService` refusal stops asking for it in that project
  (the panel then opens the first); picking it
  again, or a state or a recording of that project that offers it again (as after an agent records it back and focuses it),
  asks for it again. The commands carry it only when there is one, so the server opens the first otherwise.
  `service` is what the panel shows: the requested preview, else the first one offered. The target and state helpers
  (`PreviewTarget`, `PreviewView`, `previewKey`, `sameTarget`, `useStablePreviewTarget`, `serviceStateOf`) live in
  `preview-view.ts`. It keeps the last `preview.state` of every target and mode, takes a
  `preview.refused` of its own target and mode as `refusal` until the next state arrives, increments `reloadCount` on a
  `preview.reload` of its own target (also while the panel is hidden, so it shows the saved version when it becomes
  visible) so both `ProxyPreview` (with a fresh ticket) and `TunnelPreview`/`TunnelFrame` remount the iframe, and
  offers `retry` (`preview.retry`) and `rebuild` (`preview.rebuild` of the shown service). There is no start or stop button: a set-up preview is always open.
- `PreviewBody` renders every state but a running shown service, the same for both panels: checking ("Checking the
  preview…" until the first answer), not set up (`configured: false`: "This app isn't ready to preview yet" and "Ask to
  set up the preview", which hands `setUpPreviewPrompt(project)` to the composer of the conversation through
  `onDraft`), starting (a status line with a spinner: `Running "<step>"…` while a setup step is not done, "Starting the
  preview…" while stopped, `Waiting for the services "<name>" needs…`, `Preparing "<name>"…`, `Starting "<name>"…` or
  `Building "<name>"…`), and failed (an alert naming the first failure: `The setup step "<name>" failed.`, `Preparing
  "<name>" failed.`, `"<name>" failed.` or `Building "<name>" failed.`, and "Try again"). Under the line, the
  `PreviewTimeline` (`preview-timeline.tsx`): one row per setup step, then per phase of each service in run order
  (`timelineOf` in `preview-timeline-model.ts`: the phases before the current one `done`, the later ones `waiting`), each a
  collapsible with an icon and a written status (Waiting, In progress, Done, Running for a `start` that is up, Failed),
  the name, the phase and "not needed by this app", dimmed, for a service the shown one does not need (`neededBy`).
  Opening a row reads its output live (`usePreviewOutput`, while the panel is `active` and the connection open; a new
  reading with a new id after a reconnection, an `unwatch` when the row closes, the panel hides or the source changes;
  at most 4,096 lines kept) in `PreviewLog`: a `role="log"` block that follows new lines while scrolled to its end and
  otherwise offers "Jump to the latest output", "No output yet.", the cut note, "Copy the log" and a refusal. A failed
  row also shows its error and "Request a fix", which hands `fixPreviewPrompt` to the composer (the preview shown, the
  project and task folder, the step or phase, the error and the last 150 lines of what the row read in a fenced block,
  then the request to fix that preview and show it again; how to fix it is the agents' `project-preview` skill, never
  the message). The first failure the shown service suffers (`failedEntries`: the causes first, a
  `preview.dependencyFailed` after them, and the shown service's own first within each) opens by itself; the rest open on demand. When the shown service runs while one it needs failed (a
  database that stopped after the front started), the frame stays and the timeline of those failures shows above it,
  under "The app is running, but a service it needs stopped.", with the same "Try again". A setup step that failed under a running
  service is named instead (`The setup step "<name>" failed.`). With nothing it needs failed, a running shown service
  shows above the frame `Running "<step>"…` while a setup step runs again, else, when its state says
  `dependenciesChanged`, "The app's dependencies changed since its setup ran." and "Update dependencies", which sends
  `preview.retry`. A service the shown one does
  not need failing shows only in the timeline. A `refusal` shows above them as "The preview can't be shown right now."
  with the reason, and "Try again" when no state has arrived yet. The running state is the panel's own content.
- The commands of the recorded preview: "Preview commands" of `PreviewMenu` opens `PreviewCommandsDialog` (`preview-commands-dialog.tsx`), which reads
  the commands with `project.preview.get` (`usePreviewCommands`, which runs `useRecordedDocument`
  (`use-recorded-document.ts`: the read, the save and its answers, the read again on a change, the connection lost
  mid-save) over the `editorReducer` of `preview-commands-editor.ts`, itself built on the shared `documentReducer` of
  `recorded-document-editor.ts`, which holds the document read (`base`), the draft, whether it was edited and newer
  content read over edits, `latest`; `DocumentNotices` of `recorded-document-notices.tsx` shows the alerts every such dialog has) and shows each setup step's command and, per service (a
  `fieldset` named after it), its command, cleanup, preparation and, for a page, build, in monospace text areas; which steps and
  services there are stays as recorded. "Save" (enabled once something changed) sends `project.preview.save` with the
  revision read; `saved` closes it with a toast, `invalid` shows each issue under its field (`aria-invalid`,
  `aria-describedby`; `draftFields` lists the fields once, for the form and for the issues of no field) and the ones of
  no field in a list above. A `preview.changed` reads the commands again unless a save of the dialog is pending (that save answers a conflict with newer commands): with nothing edited
  they become the draft; over edits, at another revision, they wait as `latest`, like the commands a `conflict`
  answers, and "Load the latest" takes them, dropping the edits. A
  refusal, a failure to read and a connection that closes before the answer show as alerts.
- The variables of the services: "Variables" of `PreviewMenu` opens `PreviewVariablesDialog`
  (`preview-variables-dialog.tsx`), for the project folder and its task folders alike. It reads and saves through `usePreviewVariables`, which runs the same `useRecordedDocument` over the
  `editorReducer` of `preview-variables-editor.ts` (also built on `documentReducer`, with the same `DocumentNotices`), and is
  a form with one block per service of the
  recorded preview and two columns, key and value, in plain text, with add and delete row and multi-line values; the
  form checks the rules of `packages/protocol/src/project-variables.ts` before sending `project.variables.save`. The
  menu shows an attention marker while any key of the shown project's services has no value, computed from the
  value-free `project.variables.keys` read and the `missing` flag of `project.variables.changed`; in the form the keys
  without a value are highlighted. Values live only in the dialog's memory, never in `localStorage` or `sessionStorage`,
  are dropped when it closes, and value fields set `spellcheck="false"` and `autocomplete="off"`. A change broadcast
  reloads a form with no edits and leaves one with edits.
- Running (`ProxyPreview`): an iframe of `http://<page hostname>:<proxyPort><path>?__arc_ticket=<ticket>` (`previewTicketAddress`, with the path of `usePreviewPage`) with
  `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"` (the proxy is another origin by port, so it
  cannot reach the app, and the access token stays on the app origin); reloading requests a fresh ticket and remounts the
  iframe. Its menu item "Open preview in a new tab" (disabled only while its own opening is in flight) opens the current page, which on a phone is the way to see the app full screen.
  The ticket of the frame comes from `usePreviewTicket({ target, service, host, port, refresh, active })`, which asks again when the target, the service, the proxy port or `refresh` (the reload count and the `preview.reload` count) changes, drops the ticket while the preview does not run, and returns `{ ticket, error, retry }`. A refusal or a timeout is `error`, which the panel shows as the refusal alert with "Try again" (`retry` asks again); an answer for an earlier target is ignored because each answer is keyed by the request it belongs to.
  `requestPreviewTicket` (`src/preview/request-preview-ticket.ts`, beside the tunnel client) sends the `preview.ticket` command with its own `requestId` and takes the answer that echoes it, so two callers never share a ticket; it gives up after 10 s, within the 60 s ticket life, or when its `AbortSignal` aborts. A refusal is answered at once: the `preview.refused` of a ticket request carries the command's `requestId` and the call rejects with `PreviewTicketRefusedError` holding the translated reason; a missing answer rejects with `PreviewTicketTimeoutError`, translated too.
  That item calls `openPreviewInNewTab` (`src/preview/open-preview-in-new-tab.ts`): it opens a blank window synchronously in the click (what popup blockers allow), asks for a fresh single-use ticket, and sets the window to the ticket address, so the opening browser redeems the ticket and gets its own session cookie (`Lax`, a top-level navigation). On a failure it closes the blank window and rejects, and the panel shows the reason as a toast. The desktop app denies the blank window (`window.open` returns `null`), so the helper opens the ticket address on its own and the navigation guard sends it to the system browser, which redeems it the same way. The access token is never in the address. The tunnel has no such item: its frame is relayed by the page, so the full-height Preview section is its full-screen view.
- The panel picks strictly by connection transport: `websocket` shows `ProxyPreview` (authenticated proxy iframe);
  `webrtc` shows `TunnelPreview`; `turn` shows "Preview needs a direct connection" and opens no preview channel.
- The proxy is plain HTTP, and a browser blocks an http iframe inside a page served over https (mixed content). Only for
  that constraint, `ProxyPreview` checks `location.protocol`: on an https page it shows "Preview over this connection
  needs the page to be opened over http, or a direct remote connection." and asks the server nothing. The choice between
  proxy and tunnel never looks at the hostname.

## Remote preview (web app)

- `TunnelPreview` asks `GET /preview-config` (`usePreviewOrigin`) which static preview origin shows previews; `null` or a
  failure shows why. It works in bundled mode and in dev mode with "Live reload" checked in the menu, each with its own state
  and `PreviewBody`, for the shown preview. "Build again", in the menu of the bundled mode, sends `preview.rebuild` of it;
  a new `revision` remounts the frame. A preview without a build always opens in dev mode: "Live reload" is checked and
  disabled with the reason under it, and a `note` says so while it starts (`PreviewBody`) and connects (`TunnelFrame`).
- A running preview mounts `TunnelFrame`, which calls `IServerConnection.openPreviewChannel` (only `WebRtcServerConnection`
  has it: an `arc-preview` data channel on the active `RTCPeerConnection`), builds a `PreviewTunnelClient` over it
  (`useTunnelPreview`) and shows two iframes of the dedicated preview origin (`origin`) with a per-mount `sessionId`:
  `/__arc/relay.html?parent=<app origin>&session=<sessionId>` (hidden) and, once it reports `relay.ready`,
  `<path>?__arc_session=<sessionId>` (`previewSessionAddress`; `pageAddress` takes the parameter out of the address the
  page reports) with `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`.
- `PreviewBridge` is the only way from the preview's messages to the tunnel: it accepts a message only from the preview origin and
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
  mode, service) names the preview, which `PreviewTargetService` resolves; the session answers `ready` only when that
  service runs.
  A connection that `isRelayed()` is refused (`error` 403, "Preview needs a direct connection") at the target and on
  every request. The session only ever reaches the build folder of the named service and, in dev mode, its loopback port.
- Requests are `request`, `requestBody`, `requestEnd`; answers `response` (status, headers, `encoding` `identity` or
  `gzip`), `responseBody` in chunks of at most `PREVIEW_CHUNK_BYTES` (32 KB) and `responseEnd`. A path must start with a
  single `/` and hold no control character (`isSafeRequestPath`), otherwise `error` 400.
- Flow control: each side bounds the body bytes it has sent and not seen acknowledged to `PREVIEW_WINDOW_BYTES` (256 KB)
  for the whole connection (`PreviewSendWindow`), and acknowledges what it consumes in steps of 32 KB
  (`PreviewAckCounter`, `ack` frames with request id 0).
- Bundled mode serves the files of `IPreviewBundlePort.read` (`/` is `index.html`), `GET` and `HEAD` only (a document
  request for a path without a file gets `index.html`, since it is a route the app draws; any other gets `404`), with an
  `etag` (an `If-None-Match` that matches gets 304) and gzip for text of 1 KB or more. Dev mode forwards each request
  of the tunnel through `IPreviewUpstreamPort` (`NodePreviewUpstreamAdapter`: `node:http` to `127.0.0.1:<port>`, `ws`
  for sockets) with its own `Host` and an uncompressed answer, and gzips text answers; a redirect to the dev server's
  address stays relative. The tunnel upstream serves only a session of the data channel and has no ticket or cookie.
  The WebSocket transport does not use it: `IPreviewProxyPort` (`NodePreviewProxyAdapter`, started by
  `PreviewRun` when a dev web service answers) listens on a port of its own and pipes bytes to the dev server,
  upgrades included. Each relayed request lives as long as the answer to its client (an `AbortController` aborted
  when that answer closes), an upstream failure after the answer started cuts it instead of answering again, and an
  upgrade pipes the two sockets at once, so a client that leaves ends what it opened upstream and the proxy never
  writes to an answer that is gone. The adapter only forwards HTTP and WebSocket traffic and answers the restarting
  page; who may use the proxy is `PreviewProxyAccess` (`services/preview-proxy-access.ts`, one per proxy, tested without sockets): it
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
- The app page cannot read the address of the preview frame, so the host puts `<script src="/@arc/page.js">`
  (`PREVIEW_PAGE_SCRIPT_PATH`) in the documents of a preview, in the proxy and in the tunnel session (dev and bundled).
  `utils/preview-page-script.util.ts` owns the script, which answers take it (`takesPageScript`: a document request,
  `text/html`, not `204`, `206` or `304`, not compressed) and where the tag goes (`insertPageScript`: after `<head>`,
  else after the doctype, else at the start). `PreviewPageScriptTransform` holds at most `PAGE_SCRIPT_SEARCH_BYTES`
  (64 KiB) of a streamed document. The proxy asks the dev server for a document with `accept-encoding: identity` and
  without `if-none-match` and `if-modified-since` (a `304` would show a copy cached without the script), and
  drops `content-length` and `accept-ranges` of what it changes; the tunnel injects before it gzips, and a bundled file
  keeps its `etag`. Both serve the script themselves, the proxy only to an authenticated request.
- The script removes its own tag, and runs further only in a frame whose parent is the top window. It posts
  `page.at` (`previewPageReportSchema`: `path` with search and hash, `canGoBack`) to the parent on load, on a page
  restored from the back cache and on each navigation, and goes back on `PREVIEW_PAGE_BACK_MESSAGE` from the parent
  through the Navigation API, which only counts the frame's own entries. Without that API it follows `hashchange` and
  `popstate` and reports `canGoBack: false`.
- `/__arc/probe` answers 1 MiB of zeros from the host, which the web app times to tell a direct connection from a relay
  it could not detect.
- Dev-mode WebSockets (`socketOpen`, `socketOpened`, `socketMessage` with a text or binary byte first, `socketClose`),
  at most 16 per connection; at most 64 requests at once, request bodies up to 8 MiB.
- Every request counts as someone looking (`PreviewRunsService.touch`), so a preview in use never stops as idle.

## Measured limits of the remote preview

- Over a direct connection a cold load of the bundled mode takes 0.3 s on good Wi-Fi (20 ms, 50 Mbit/s) and 1.3 s on 4G
  with gzip; the dev mode takes 0.5 s and 7 s with gzip, and 36 s without it on 4G, hence bundled as the default for
  remote devices. Hot reload takes about 80 ms on good Wi-Fi and 255 ms on 4G.
- Packet loss and reordering drive the slow cases, not bandwidth, since SCTP takes reordered packets for lost ones.
- Through the TURN relay (`TURN_MAX_BPS` 256 KiB/s) a dev load takes about 10 s raw, saturates the link and delays every
  message of the conversation by seconds, so the preview is off over the relay.
- `RTCDataChannel` messages up to 262 144 bytes work in Chromium and WebKit; a transfer paced only by `bufferedAmount`
  raises the ping of the shared connection from under 1 ms to about 25 ms, which the application window keeps small.
