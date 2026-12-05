---
name: desktop
description: >
  The Electron desktop app in packages/desktop: the main process that supervises the server as a child process (fork,
  restart with backoff, shutdown with a deadline, process tree kill), the server output log, the port picker, the projects
  folder chosen on the first launch, the main and splash windows, the navigation guard, the tray, single instance,
  preferences, the fatal error reporter and pnpm dev:desktop. Use when touching packages/desktop, how the app starts or
  stops the server, or how the window reaches the web app.
---

# Desktop app

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: how the server is started and stopped, what the app
> passes to it, how the window is secured or signed in, the tray, the preferences or the layout of the package. A
> refactor that keeps the described behaviour leaves it alone.

The app is an Electron shell around the server and the web app that Docker and `pnpm dev` also run. It has no renderer
of its own: the main window loads `http://127.0.0.1:<port>/`, the page the server serves.

## Layout and testing

- `src/main.ts` is the only file that imports `electron` and builds real windows, dialogs, the tray and the fork. It
  holds wiring and no logic, and is outside the tests. Every other file receives Electron, `child_process` and file
  system access through its constructor or a small interface (`IFolderFileSystem`, `IServerLauncher`, `ITray`,
  `ISplashBrowserWindow`, `IAppWindow`, `IDesktopDialogs`), so Rstest covers it with fakes and no `rs.mock`.
- Fakes shared by specs live in `testing/` folders (`FakeServerLauncher`, `ManualTimers`, `FakeAppWindow`).
- Specs wait on `rs.waitFor`, never on real timers; the supervisor takes its timers as `ITimers`.
- `src/windows/splash/` is static (HTML, CSS, a plain script and a CommonJS preload). `scripts/copy-assets.mjs` copies it
  and the tray icon into `dist/` after `tsc` (TypeScript 6, like `protocol`). Type checking uses TypeScript 7.
- Imports of `@agent-remote-control/protocol` resolve to its build at runtime, so `protocol` is built first.
  `pnpm dev:desktop` builds protocol, server, web and desktop, then runs Electron with `ARC_DEV_NODE` set to the Node.js
  that runs the script. `scripts/sign-dev-electron.mjs` (postinstall) signs the development `Electron.app` ad hoc on macOS.

## The server process

- `resolveAppLayout` decides the files: in development the builds of the sibling packages and `ARC_DEV_NODE` (or `node`),
  installed `<resources>/server/dist/main.js`, `<resources>/web` and `<resources>/toolchain/bin/node`.
- `buildServerLaunch` is the whole configuration of the server, passed as environment variables: `ARC_ENV_FILE` empty (no
  `.env`), `DATA_DIR` (`<userData>/data`), `WORKSPACE_DIR`, `PORT`, `HOST` (`127.0.0.1`, or `0.0.0.0` with `lanAccess`),
  `WEB_STATIC_DIR` and, when installed, `ARC_TOOLCHAIN_DIR`. The access token is never an argument or a variable.
- `ForkServerLauncher` calls `child_process.fork` with `execPath` the bundled Node.js, `stdio: ['ignore', 'pipe', 'pipe',
  'ipc']`, `windowsHide` and `detached` off Windows, which makes the server the leader of a process group.
- `ServerSupervisor` parses every message with `serverToAppMessageSchema` and drops what does not parse:
  - `ready` resets the failure count and tells `ServerOutput` to hide the token. `portInUse`, `wayIn` and `notify` reach
    the subscribers. `restart` stops the server and starts it again with the configuration as it is then.
  - A crash restarts after 1 s, 5 s and 30 s; the fourth crash emits `failed`, and `retry()` starts again.
  - `close()` sends `shutdown`, waits up to 10 s for the exit, then ends the process tree (`killProcessTree`: `kill(-pid)`
    off Windows, `taskkill /PID <pid> /T /F` on Windows). The tree is also ended after a crash, for what the server left.
- `ServerOutput` keeps the last 200 lines for the error screen and appends every line to `<DATA_DIR>/logs/server-output.log`
  (rotating at 5 MB to `.log.1`). The output must not hold the token.
- `Shutdown` handles `before-quit` once: it prevents the quit, runs `supervisor.close()`, then `app.exit(0)`. Closing the
  last window does not quit; the tray keeps the app alive.

## First launch, port and folders

- `Bootstrap.run` order: projects folder, port, splash "starting", `supervisor.start()`.
- Projects folder: asked on the splash window (suggested `~/ARC Projects`, "Choose another folder…" opens the directory
  dialog) until `ProjectsFolder.check` returns no `problem`; a `warning` (cloud-synced folder, long Windows path) needs the
  person's confirmation. A saved folder that no longer exists is reported on the splash window before the server starts.
  The tray's "Change…" runs the same check, restarts the server and says the old projects stay.
- Port: `PortPicker.first()` saves 4317 or the first free port after it in the preferences. On `portInUse` the app saves
  `PortPicker.after(busy)`, shows a note and sends `setting { key: 'PORT' }`; the server answers `restart`. The port of
  every `ready` is saved, so the origin stays the same between launches.
- `preferences.json` in the user data folder (`Preferences` over `JsonPreferencesFile`): `port`, `projectsFolder`,
  `lanAccess`. An unreadable file means the defaults.

## Window

- `MAIN_WINDOW_OPTIONS`: `contextIsolation`, `sandbox`, no `nodeIntegration`, no preload. The splash window has only its
  preload, which exposes `arcSplash.onState` and `arcSplash.act`; its page uses `textContent` and a restrictive CSP, and
  `SplashWindow.handleAction` accepts only the four known actions.
- Every load goes to `http://127.0.0.1:<port><path>#token=<token>`; the web app stores the token and clears the hash.
- `NavigationGuard` stops `will-navigate` and `will-redirect` to any origin but the server's, and denies every
  `window.open`; `http` and `https` addresses go to `shell.openExternal`, nothing else is opened.
- The tray offers Open ARC, Open on another device (loads `/?share=1`), Projects folder (Open, Change…) and Quit ARC.
- A second launch shows the window of the running app (`claimSingleInstance`). A fatal error is logged to
  `<DATA_DIR>/logs/desktop.log`, shown once in a dialog and ends the app with code 1 (`FatalErrorReporter`).

## Checklist

- [ ] No new `electron`, `child_process` or `fs` import outside `main.ts` and the thin adapters.
- [ ] Every new file has a spec and the package stays at 100% lines, statements and functions.
- [ ] Nothing writes the token to a log, a command line or an environment variable.
