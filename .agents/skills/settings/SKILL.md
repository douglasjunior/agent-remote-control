---
name: settings
description: >
  Runtime settings of the server: the settings module, SETTINGS_CATALOG (key, environment variable, zod schema,
  default, kind, group, live or restart), the precedence saved value > environment variable > default, the settings
  the app that runs the server manages (ARC_APP_MANAGED_SETTINGS, source app), the SQLite setting store, IRuntimeSettingsPort, ISettingsChangeNotifierPort, the config services that read through them, and how
  .env loads. Use when adding or reading a setting or environment variable, making a module react to a changed setting,
  or touching the settings commands.
---

# Settings

> **Maintaining this skill**
>
> Update this document whenever any rule described here changes: the catalog contract, the precedence, the store,
> the ports, the list of live and restart settings or the environment loading. A refactor that keeps the described
> behaviour leaves it alone.

`packages/server/src/modules/settings/` owns what the user changes from the web interface while the server runs.
Every module that reads a setting imports `SettingsModule`.

## Catalog

- `SETTING_SCHEMAS` (`@agent-remote-control/protocol/settings`) holds the zod schema of each setting's value, by the
  name of the environment variable it overrides; the server checks every change with it and the web form checks its
  fields with it, so both show the same messages.
- `SETTINGS_CATALOG` (`constants/settings-catalog.constant.ts`) completes each key with `env`, `defaultValue`, `kind`
  (`boolean`, `integer`, `text`, `choice` with `options`, `secret`), `group` (the section of the settings page:
  `general`, `network`, `discord`, `web`, `remote`, `agents`, `shell`, `turns`, `speech`, `system`), `apply` and, for
  some, `envOnly`. Its
  order is the page's within a tab; the web app picks the tab of each setting from its key or group.
- The catalog holds every variable the server reads. An ESLint rule (`no-restricted-properties` on `process.env` in
  `eslint.config.js`) refuses a read anywhere else in `packages/server/src`, except specs, `testing/`, `env-config.ts`,
  the settings and paths modules and the adapters that pass the environment on to a child process. An agent adapter
  may also read a variable of its CLI, outside the catalog, to look where the CLI looks (`CursorAdapter`: the credential
  store and the API endpoint of the Cursor CLI), with an `eslint-disable` line that says so.
- `apply: 'restart'` marks a value the server reads only as it starts: `WORKSPACE_DIR`, `PORT`, `HOST`, `WEB_ENABLED`,
  `WEB_ACCESS_TOKEN` and `STT_PROVIDER`. Every other setting is `live`. `STT_WHISPER_BIN` and `STT_FFMPEG_BIN` are live and empty by default: empty looks in `DATA_DIR/speech/bin`, then on the `PATH` (the `speech-to-text` skill), and the Docker image sets them. `STT_DEVICE` (`auto`, `gpu`, `cpu`) is live too. `SpeechSetupService` listens to `STT_MODEL`, `STT_DEVICE` and the two executables to re-read the setup state (a change of `STT_DEVICE` also looks for the device again).
- `envOnly: true` (group `system`) marks a setting the database cannot hold, because it locates the database, the
  `.env` or what the desktop app ships: `DATA_DIR`, `ARC_ENV_FILE`, `ARC_RESOURCES_DIR` and
  `WEB_STATIC_DIR`, plus `ARC_APP_MANAGED_SETTINGS` (below). The page shows them read-only.
- `ARC_APP_MANAGED_SETTINGS` (comma-separated keys) names the settings the app that runs the server sets through their
  variables. The desktop app passes `WORKSPACE_DIR`, `PORT`, `WEB_ENABLED` and `WEB_ALLOWED_ORIGINS`
  (`APP_MANAGED_SETTINGS` in `packages/desktop/src/server/server-launch.ts`): its window reaches the server through the
  web channel, on the port it picked and from the renderer's origins, and it changes the projects folder through its own
  flow. A named setting resolves like an `envOnly` one with source `app`; an `envOnly` or unknown key in the list is
  ignored. `PUSH_ENABLED` (group `web`, shown in General as "Notifications", default on) turns off every notification
  the server sends (push and the desktop app's native ones) and registering push; `NotifiersService` and the push use
  cases read it on every use.
- `NODE_ENV`, `PATH` and the variables the server sets for a CLI itself (`CLAUDE_CODE_EXECUTABLE`, `COPILOT_ALLOW_ALL`)
  stay out of the catalog.
- Secrets (`kind: 'secret'`): `WEB_ACCESS_TOKEN` and `DISCORD_BOT_TOKEN`. No child process receives a
  catalog variable unless it asks for the setting (`child-processes` skill), and a secret is never passed.
- A new setting is an entry in `SETTING_SCHEMAS` and in `SETTINGS_CATALOG`, a reader through `IRuntimeSettingsPort`,
  its label and description on the web settings page (it opens in the Advanced section unless `settings-sections.ts` places it
  elsewhere; an integer whose key ends in `_MS` is edited in minutes, or in seconds when its default is under a minute, and takes a
  `positiveDuration` or `nonNegativeDuration` schema, capped at 2^31 - 1 ms because Node's timers fire at once above it), and
  a row in `docs/CONFIGURATION.md` and `.env.example`.

## Resolution

`IRuntimeSettingsPort` (`RuntimeSettingsService`): `get(key)` and `resolve(key)` (`{ value, source }`, source `saved`,
`env`, `default` or `app`), and `started(key)`, the value the server started with: a restart setting keeps it until the next
start, any other reads as `get`.

- A saved value wins, then the environment variable, then the default. A saved value the schema rejects is logged once
  (`setting_invalid`) and skipped. An `envOnly` setting skips the saved values, so one already saved has no effect:
  the variable, then the default. A setting `ARC_APP_MANAGED_SETTINGS` names does the same, with source `app`. `fallback(key)` resolves without the saved value: what a reset would apply.
- A variable set to an empty text is a value for a `text` or `secret` (an empty `DISCORD_BOT_TOKEN` keeps the bot off);
  for the other kinds it reads as unset. Booleans read `true`/`false` in any case, integers digits only, choices in
  lower case. A variable that does not parse is logged once with its value, a secret's never, and skipped.
- `RuntimeSettingsModule` loads the saved values when it is built, so a provider built afterwards reads them, and every
  change replaces them in memory. A change made by another process on the same `DATA_DIR`
  applies here on restart.
- Read a setting where the value is used, never in a constructor or a field, so a saved change applies to the next
  use: the config services (`QuestionTimeoutConfigService`, `TurnRetryConfigService`, `DelegationLimitsConfigService`,
  `ShellCommandConfigService` (`DelegationLimitsConfigService` also reads `PARALLEL_DEVELOPERS`), `AgentAuthConfigService` (the login timeouts), `ArtifactLimitsConfigService`), `WhisperCppAdapter`,
  `ConversationRuntimeService` (each idle period), `PreviewRunsService` (each idle timer), `WebUploadLimitsService` (each upload and message), `WsClientTransportAdapter` (each upgrade), `FileConsoleLoggerAdapter`
  (each new day's file), `RemoteIdentityService` and `DiscordClientService`. Never read `process.env` for a catalog key.

## Restart settings at boot

No saved setting is written into `process.env`. `RuntimeSettingsModule` (`runtime-settings.module.ts`, no imports)
provides `RuntimeSettingsService` and `IRuntimeSettingsPort` from `loadBootSettings()`: it reads the saved settings straight
from `DATA_DIR/arc.sqlite` (`readSavedSettings`, read-only better-sqlite3, `{}` while the file or the table is missing, and
`{}` with `saved_settings_unreadable` logged when the file cannot be read) and calls `markStarted()`. `PathsModule`
imports it, so `ServerEnvironmentService` (`PORT`, `HOST`, `WEB_ENABLED`, `WEB_STATIC_DIR`) and
`WorkspaceDirectoryService` (`WORKSPACE_DIR`) read `started(key)` before the database module opens, and `SettingsModule`
imports and re-exports it with the store, the checks and the changes. `app.module.ts` calls `loadBootSettings()` to decide
whether `WebModule` loads. `main.ts` only loads the environment file, builds the application and reads the port and host
from `ServerEnvironmentService`.

- `started(key)` is what the server runs with: `markStarted()` remembers each restart setting's value, `pendingRestart()`
  lists those whose resolved value differs since. Read a restart setting with `started`, never `get`, so the value in use
  stays the one the server started with.
- A child process receives a restart setting only through `IChildEnvironmentPort` (`settings: [...]`, `child-processes`
  skill), which reads `started`. A secret never does. The catalog holds no option of an agent CLI: a CLI reads its own
  configuration, and a variable the server's environment sets for it reaches it like any other.
- `fallback(key)` reads `process.env` as the environment gave it, since nothing replaces its variables.

## Changes

- `ChangeSettingsUseCase.execute({ values?, reset? }, { crossOrigin?, listeningPort? })` checks every key against the catalog and every value against its
  schema, and saves the parsed values (`reset` removes saved values, so the variable or the default applies again) whole
  or not at all; it answers `{ ok: true }` or `{ ok: false, error }` (`Unknown setting: X`, `X: <schema message>`,
  `X cannot be changed and reset at once`, `X can only be set with its environment variable` for an `envOnly` key,
  whether changed or reset, `X is set by the app that runs the server` (`settings.appManaged`) for a key whose source is
  `app`). It then refuses a change that would lock the user out: a change of `WEB_ENABLED`,
  `DISCORD_ENABLED` or `DISCORD_BOT_TOKEN` that leaves the web interface off and the Discord bot off or without a token,
  `HOST=127.0.0.1` from a device of the network (`fromNetwork`), turning remote access off (`REMOTE_ENABLED` or
  `WEB_ENABLED` off) or changing `REMOTE_URL` from a browser that reaches the server over remote access (`viaRemote`,
  `settings.keepRemote`), `WEB_ALLOWED_ORIGINS` sent from a page whose origin the
  new list leaves out (`crossOrigin`, the origin of a connection that is not same-origin, compared as `new URL` writes
  it), a `PORT` another process listens on at `HOST` (other than `listeningPort`), and a `WORKSPACE_DIR` that is
  relative, a system folder, a folder of ARC itself, or whose nearest existing folder cannot be written; nothing is
  created (`ISettingChecksPort`: `projectsFolderProblem(path)` and `isPortFree(port)`, `NodeSettingChecksAdapter`). It logs `[Settings Changed]` with the keys, never the values.
- `ISettingsStorePort` (`SqliteSettingsStoreAdapter`, table `setting`: key, value as JSON, `updated_at`): `load()` and
  `save(values, removed)`, one transaction that resolves to every saved setting.
- `ISettingsChangeNotifierPort`: `onChange(listener)` returns the unsubscribe function; `notify(keys)` calls each
  listener with the keys whose resolved value changed, after the change is in memory. A listener that throws or rejects
  is logged (`settings_listener_failed`) and the others still run. `DiscordClientService` restarts the bot on its
  connection settings;
  `RemoteClientTransportAdapter` restarts remote access on `REMOTE_ENABLED` and `REMOTE_URL` (`REMOTE_ACCESS_SETTING_KEYS`); `WebUploadLimitsService` broadcasts
  `upload.limits` on `WEB_UPLOAD_MAX_MB` and `WEB_MAX_ATTACHMENTS`. An `envOnly` setting never changes while
  the server runs, so no module listens to it.
- `GetSettingsUseCase` lists every setting with its value, source, default, kind, group, `apply`, `env` and `envOnly`; a secret shows
  only `{ set: boolean }`, so no channel can leak it. The page shows a setting read-only when it is `envOnly` or its source
  is `app`.
- The web channel serves both through its `settings.*` commands and adds the user language, which lives with the
  preferences and has no environment variable.

## Environment loading

`loadEnvironment()` (`src/env-config.ts`, called once by `main.ts` before `AppModule` loads, and by `migrate-legacy.ts`) loads the file `ARC_ENV_FILE`
names (unset: the root `.env`; empty: none, as the desktop app runs the server) with
`ConfigModule.forRoot`, expanding `${VAR}` against a copy of `process.env`: `dotenv-expand` writes into the object it
expands against and treats an empty variable as unset, so expanding against `process.env` itself would let the file
replace a variable set empty. A variable already in the environment, empty included, wins over the file.

## Testing

- `testing/stub-runtime-settings.ts`: `StubRuntimeSettings` gives each setting its default unless the spec passes a value
  (fixed, or a function read on every use), and `set(key, value)`; values read as `saved`.
- `testing/fake-setting-checks.ts`: `FakeSettingChecks` with `busyPorts` and `folderProblems`.
- `testing/fake-settings-store.ts`: `FakeSettingsStore` keeps the saved values in memory; `failNextSave` rejects once.
- A spec that compiles a module importing `SettingsModule` points `DATA_DIR` at a temporary directory with
  `useTemporaryDataDir()` (`test/temporary-data-dir.ts`) and closes the module.

## Checklist

- [ ] The key is in `SETTING_SCHEMAS` and `SETTINGS_CATALOG` with its default accepted by its schema.
- [ ] It is read through `IRuntimeSettingsPort` where it is used; `apply` says `restart` only when it cannot apply live.
- [ ] A module that holds state built from a setting listens to `ISettingsChangeNotifierPort` and unsubscribes on destroy.
- [ ] `envOnly` only for a setting that locates the database, the `.env` or a folder the desktop app ships (and
  `ARC_APP_MANAGED_SETTINGS`); a setting the desktop app depends on goes in its `APP_MANAGED_SETTINGS` instead.
- [ ] A restart setting is read with `started`, and a child process that needs it lists it in `settings` of its environment.
- [ ] Secrets have `kind: 'secret'` and never reach a log or an event.
