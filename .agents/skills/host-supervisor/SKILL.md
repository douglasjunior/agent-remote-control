---
name: host-supervisor
description: >
  The server run as a child process of an app (the desktop app): the host-supervisor module and ISupervisorPort over
  the IPC channel child_process.fork opens, the supervisor messages of packages/protocol (ready, restart,
  notify, activity, shutdown), shutdown with app.close(), the settings the app manages, the way-in module that announces the
  token and links on the terminal and gives the LAN links to a page on the server's machine, HOST, ARC_ENV_FILE and the user's shell: its PATH, variables, functions and aliases (IUserShellPort). Use when touching process.send,
  the supervisor messages, how the server starts or stops, or how it finds CLIs on the PATH.
---

# Host supervisor

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: the message contract, which module may use the IPC
> channel, the shutdown sequence, the presenters of the way in, or how the `PATH` is built. A refactor that keeps the
> described behaviour leaves it alone.

The desktop app starts the server with `child_process.fork`, which opens an IPC channel. Docker, `pnpm dev` and
`node dist/main.js` have none. The server behaves the same either way, except for what this skill lists.

## The channel

- `packages/server/src/modules/host-supervisor/` is the only module that touches `process.send` or the `message` and
  `disconnect` events of `process`. Any other module that needs the app goes through `ISupervisorPort`.
- `HostSupervisorModule` binds `ISupervisorPort` in a factory: `ProcessIpcSupervisorAdapter` when `process.send` is a
  function, `DetachedSupervisorAdapter` (`attached: false`, sends nothing, hears nothing) otherwise.
- The messages are the zod schemas of `@agent-remote-control/protocol/supervisor-message`
  (`serverToAppMessageSchema`, `appToServerMessageSchema`), parsed by both ends. A message that does not parse is logged
  (`supervisor_message_invalid`) and dropped. A listener that throws is logged (`supervisor_listener_failed`).
- A closed channel (`disconnect`) reaches the listeners as `shutdown`: the server never outlives the app that forked it.
- `send` drops the message once the channel is closed.

| Direction | Message | Sent by |
|---|---|---|
| Server → app | `ready { port, token }` | `HostSupervisorService.reportListening()`, which `main.ts` calls right after `app.listen`, whatever the settings leave on (the web channel included) |
| Server → app | `restart` | `HostSupervisorService`, for "Restart now" |
| Server → app | `notify { kind, title, body, conversationId }` | Native notifications; the app writes the text of `kind` in its own language |
| Server → app | `activity { runningTurns }` | `TurnActivityReporterService`, see "Running turns" |
| App → server | `shutdown` | Handled by `HostSupervisorService.bindLifecycle` |

- The token travels over the channel only, never on a command line or in a log.

## Running turns

The app asks before a restart to update only while turns run (the `desktop` skill), so the server reports them.
`TurnActivityReporterService` reads the orchestrator's `ITurnActivityPort` (what counts as a running turn is in the
`orchestrator` skill) and, supervised, sends `activity` with the count once the application starts
(`onApplicationBootstrap`, before `ready`) and on every change, with no polling; unsupervised it subscribes to nothing.
It lives in `TurnActivityReportModule` (`turn-activity-report.module.ts`, imported by `AppModule`), apart from
`HostSupervisorModule`: the orchestrator reaches `HostSupervisorModule` through the preview, remote and way-in modules, so
that module importing the orchestrator would be a cycle.

## Shutdown

`main.ts` calls `bindLifecycle(() => app.close(), code => process.exit(code))`. The first `shutdown` closes the
application, so the Nest shutdown hooks stop previews and `ChildProcessRegistryService` ends every child process still
running (agent CLIs, logins, dev servers, set-up and workspace commands) with the processes they started, then exits with 0, or with 1 when closing
throws. Windows cannot deliver a signal a child process handles, so the app ends the server this way on every system.

## Port and restart

- The app passes the port as `PORT`: the one it used last while it is free, so the LAN links survive restarts (the
  `desktop` skill). When `app.listen` fails, with `EADDRINUSE` or any other error, the process ends with the error:
  under an app that is a crash before `ready`, and the app picks a new port before it starts the server again. The
  server tells the app nothing about it.
- The app passes the origins of its renderer in `WEB_ALLOWED_ORIGINS` (`app://arc`, and the dev server's origin in
  development): the renderer is not served by the server, so its WebSocket is cross-origin. The setting accepts
  `scheme://host` origins that `new URL` has no origin for.
- `IServerRestartPort` (`HostSupervisorService`): `canRestart()` is true under an app or in a container (`/.dockerenv`,
  `ServerEnvironmentService.runsInContainer()`); `restart()` sends `restart` to the app, or in a container closes the
  application and exits with `CONTAINER_RESTART_EXIT_CODE` (75), not 0, so an `on-failure` policy restarts it too.
- A restart setting saved from the settings page sends nothing: the page lists it as pending until "Restart now".
- The app names the settings it sets in `ARC_APP_MANAGED_SETTINGS` (the `settings` skill): the desktop app's
  `WORKSPACE_DIR`, `PORT`, `WEB_ENABLED` and `WEB_ALLOWED_ORIGINS`. The server uses the app's values whatever was saved,
  the page shows them read-only with source `app` and `ChangeSettingsUseCase` refuses them, so no saved value can lock
  the app's window out or give the projects folder a second owner.

## The way in

`WayInService` (`way-in` module) owns the token and the links shown to a person, built by `WayInLinksService`.
`RemoteLinkService.publish(link | null)` calls
`setRemoteLink(link | null)`; `main.ts` calls `announce()` after `app.listen`. It announces `WayIn` (port, token, local
URL, LAN URLs, remote link) to every `IWayInPresenterPort` as soon as the server listens, without waiting for remote
access, and again on each change, never the same URLs twice in a row, and nothing while the web channel is off. The
remote link is null until remote access reports one, so a failed or slow remote start never delays the banner, which
is written again when the link arrives after it.

- Unsupervised, the presenter is `TerminalWayInPresenterAdapter`, the banner written through `ITerminalPort`.
- Supervised, there is none: the app captures the server's output into a log file that must not hold the token, and
  its window signs in by itself and shows the remote link (the share dialog over `remote.link`).
- `GetLanAccessUseCase` (exported to the web channel, `lan.access.get`) answers `LanAccess` of
  `@agent-remote-control/protocol/lan-access` to the page that asks, supervised or not: `network` with
  `WayInLinksService.lanUrls()` (one link per LAN address, an empty list when the machine has none), `loopback` while the
  server listens on loopback only, and `withheld` to a page that is not on the server's machine (`onServerMachine`
  false), since every link carries the token. The answer is the `HOST` the server started with, not a saved one.

## Start

- `ARC_ENV_FILE` (`env-config.ts`): unset reads the repository root's `.env`, empty reads no file, a path reads that file.
- `HOST` (`ServerEnvironmentService.host()`, default `0.0.0.0`) is passed to `app.listen`. `loopbackOnly()` is true for
  `127.0.0.1`, `localhost` and `::1`, and then the way in has no LAN URL.
- `IUserShellPort` (`paths` module, `UserShellService`) sets `process.env.PATH`, which every child process inherits:
  the user's `PATH`, the process `PATH`, then `~/.local/bin` on every platform, Windows included (the native Claude Code installer puts `claude.exe` there, and the Cursor and Antigravity scripts install there; neither a login shell nor the Windows `PATH` always lists it), each folder once, the earliest position kept so a CLI the user put earlier wins (case-insensitive and without the trailing
  slash on Windows). `environment()` is the server's `process.env` over what the shell exports without `PATH`, `SHLVL`, `_`,
  `PWD` and `OLDPWD` (the base of every child's environment, see the `child-processes` skill); `commandShell()` is
  the shell and snapshot a command line runs with, and `problem()` why there is none. `IUserShellSourcePort` reads them:
  `LoginShellSourceAdapter` runs `$SHELL -ilc` (stdin closed, `SIGKILL` after 10 s) with a script that, for zsh and bash,
  writes the aliases and the functions not starting with `_` to `DATA_DIR/shell/snapshot.<shell>.tmp` (bash's starts
  with `shopt -s expand_aliases`), then has Node.js (`process.execPath`) print the environment as JSON between a start
  and an end marker, without the `ARC_SHELL_*` variables the script and the file travel in. The read answers once the
  end marker arrives, without waiting for the output to close (a program a startup file leaves in the background holds
  it), and text a logout file prints after it is ignored. A read that ends well renames the snapshot into place.
  `problem` is `unsupported` for another shell (`sh` and `dash` excepted: they have no functions to load), `failed`
  when the shell cannot start, prints no variables or the snapshot cannot be written, `timedOut` with its `seconds`;
  the web channel sends it as `shell.status`. `WindowsRegistryShellSourceAdapter` reads the `PATH` (PowerShell
  printing the registry variables as UTF-8 JSON, `%VAR%` expanded with user over machine over process variables) and
  has no command shell: `cmd.exe` has no functions to load. A failed read keeps the folders, variables and command shell
  already there, and the problem too while an earlier command shell stays; simultaneous calls share one read.
  `onRead(listener)` hears every read.
- `main.ts` awaits the read of the user's shell before listening, so no command runs before it (a failure is logged); `settled()` resolves once the read in flight ends, `ListAgentAvailabilityUseCase` and `CheckRequirementsUseCase` await it when they were not asked to refresh, and `PathGitAvailabilityAdapter` always does. `AcpAgentPortFactoryAdapter.isAgentAvailable` calls `refreshStale()`
  for a missing agent, which reads again in the background at most once a minute, and `ListAgentAvailabilityUseCase`
  awaits `refresh()` on "Check again" in Settings › Agents.

## Testing

- `host-supervisor/testing/fake-supervisor.ts`: `FakeSupervisor` records `sent` and plays the app with `receive`.
- `host-supervisor/testing/stub-server-restart.ts`: `StubServerRestart` with `available` and the `restarts` count.
- `orchestrator/testing/stub-turn-activity.port.ts`: `StubTurnActivityPort` plays the running turns with `set`.
- `way-in/testing/recording-way-in-presenter.ts` records each `WayIn`.
- `way-in/testing/way-in.fixture.ts`: `wayInServiceOf` and `wayInLinksOf` over fixed LAN addresses (`lanAddressesAt`).
- `paths/testing/stub-user-shell.ts`: `StubUserShell` counts refreshes and answers the variables, command shell and
  problem it was given; `StubUserShellSource` answers reads in order; `shellRead(path, read?)` builds a read.
