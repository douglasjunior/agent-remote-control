---
name: desktop
description: >
  The Electron desktop app in packages/desktop: the main process that supervises the server as a child process (fork,
  restart with backoff, shutdown with a deadline, process tree kill), the server output log, the port picker, the projects
  folder chosen on the first launch, the main and splash windows, the navigation guard, the tray, single instance,
  preferences, the fatal error reporter, pnpm dev:desktop, the packaging (toolchain download, staging, electron-builder, fuses)
  and the updates (electron-updater). Use when touching packages/desktop, how the app starts or stops the server, how the
  window reaches the web app, how it is packaged or released, or how it updates.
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
  and the tray icons (from `build/`) into `dist/assets` after `tsc` (TypeScript 6, like `protocol`). Type checking uses TypeScript 7.
- Imports of `@agent-remote-control/protocol` resolve to its build at runtime, so `protocol` is built first.
  `pnpm dev:desktop` builds protocol, server, web and desktop, then runs Electron with `ARC_DEV_NODE` set to the Node.js
  that runs the script. `scripts/sign-dev-electron.mjs` (postinstall) signs the development `Electron.app` ad hoc on macOS.

## The server process

- `resolveAppLayout` decides the files: in development the builds of the sibling packages and `ARC_DEV_NODE` (or `node`),
  installed `<resources>/server/dist/main.js`, `<resources>/web` and `<resources>/toolchain/bin/node`.
- `buildServerLaunch` is the whole configuration of the server, passed as environment variables: `ARC_ENV_FILE` empty (no
  `.env`), `DATA_DIR` (`<userData>/data`), `WORKSPACE_DIR`, `PORT`, `HOST` (`127.0.0.1`, or `0.0.0.0` with `lanAccess`),
  `WEB_STATIC_DIR` and, when installed, `ARC_TOOLCHAIN_DIR`. The access token is never an argument or a variable.
- `ForkServerLauncher` calls `child_process.spawn` on the bundled Node.js with the server entry and `stdio: ['ignore',
  'pipe', 'pipe', 'ipc']` (`fork` throws once the `runAsNode` fuse is off), `windowsHide` and `detached` off Windows, which makes the server the leader of a process group.
- `ServerSupervisor` parses every message with `serverToAppMessageSchema` and drops what does not parse:
  - `ready` tells `ServerOutput` to hide the token and starts a 60 s timer; the failure count resets only when the
    timer ends with the server still up, so a server that crashes soon after `ready` keeps counting. `portInUse`,
    `wayIn` and `notify` reach the subscribers. `restart` stops the server and starts it again with the configuration as
    it is then.
  - A crash emits `down` and restarts after 1 s, 5 s and 30 s; the fourth crash emits `failed`, and `retry()` starts again.
  - `close()` sends `shutdown`, waits up to 10 s for the exit, then ends the process tree (`killProcessTree`: `kill(-pid)`
    off Windows, `taskkill /PID <pid> /T /F` on Windows). A server that missed the deadline is killed while alive on
    every platform. After an exit (clean or a crash) the tree is ended only where `killsAfterExit` is true (not
    Windows): `taskkill /T` needs the live parent, and its pid may belong to another process by then, so what a server
    leaves behind after exiting on its own survives on Windows.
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
  every `ready` is saved, so the origin stays the same between launches. If the server answers neither `ready` nor a
  restart within 20 s of that `setting`, the app restarts the server itself (a refused setting would leave the splash
  waiting). `PortPicker` probes the address the server will bind (`serverHost`: `127.0.0.1`, or `0.0.0.0` with `lanAccess`).
- `preferences.json` in the user data folder (`Preferences` over `JsonPreferencesFile`): `port`, `projectsFolder`,
  `lanAccess`, `prereleases`. An unreadable file means the defaults.

## Window

- `MAIN_WINDOW_OPTIONS`: `contextIsolation`, `sandbox`, no `nodeIntegration`, no preload. The splash window has only its
  preload, which exposes `arcSplash.onState` and `arcSplash.act`; its page uses `textContent` and a restrictive CSP, and
  `SplashWindow.handleAction` accepts only the four known actions.
- `down` and `failed` clear the address the window would load, since another program may take the port; the splash
  window shows "starting" or the error screen until the next `ready`.
- Every load goes to `http://127.0.0.1:<port><path>#token=<token>`; the web app stores the token and clears the hash.
- `NavigationGuard` stops `will-navigate` and `will-redirect` to any origin but the server's, and denies every
  `window.open`; `http` and `https` addresses go to `shell.openExternal`, nothing else is opened. `will-navigate` covers
  the main frame only, so the preview's iframe on another origin keeps working; `PermissionPolicy` (set on the default
  session's request and check handlers) grants only `media` for the microphone alone and `notifications`, and only to
  the server's origin.
- Native notifications: `Notifications` turns the server's `notify` into an Electron `Notification` unless
  `MainWindow.showsConversation` (focused, not minimized, path `/c/<id>`); a click runs `openWindow('/c/<id>')`.
  `main.ts` sets `app.userAgentFallback` to end with `ARCDesktop/<version>` (the web app hides "Notify me on this
  device" on it) and, for Windows toasts, `app.setAppUserModelId('work.douglasjunior.arc')`.
- `main.ts` sets `userData` before anything reads it: `<appData>/ARC` packaged, `<appData>/ARC Dev` from source
  (`userDataFolder`).
- The tray icon is `trayTemplate.png` (with `@2x`) on macOS and `tray.png` elsewhere (`trayIconFile`).
- The tray offers Open ARC, Open on another device (loads `/?share=1`), Projects folder (Open, Change…) and Quit ARC, with
  the update action above them when one is ready (`createTray` returns `setUpdateOffer`).
- A second launch shows the window of the running app (`claimSingleInstance`). A fatal error is logged to
  `<DATA_DIR>/logs/desktop.log`, shown once in a dialog and ends the app with code 1 (`FatalErrorReporter`).

## Packaging

`pnpm package:desktop` runs, in `packages/desktop`: `scripts/fetch-toolchain.mjs`, `scripts/stage-resources.mjs`, the build
and `electron-builder --publish never`. Everything lands in `build/resources` (ignored by git), laid out as `resolveAppLayout`
expects: `server/dist/main.js`, `web/` and `toolchain/bin/node` (`node.exe` on Windows, with `npm.cmd` beside it).

- The logic of both scripts is in `scripts/lib/*.mjs` and takes `fetch`, the file system and process runners as `deps`; the
  specs cover it with fakes. The `.mjs` entry files only wire the real ones and are outside the tests.
- `fetch-toolchain.mjs` takes the version from `.node-version`, verifies the archive against the release's
  `SHASUMS256.txt`, and on Windows verifies MinGit against the `digest` of its GitHub release asset and sets
  `core.longpaths`. No checksum is written in the repository. MinGit sits in `toolchain/git` (its `cmd` folder is not on
  the server's `PATH`).
- `stage-resources.mjs` builds protocol, server and web, runs `pnpm deploy --prod --config.node-linker=hoisted` with the
  toolchain's Node.js first on the `PATH` (so `better-sqlite3` is the binary of that runtime), copies `dist`, `templates` and
  the web build, removes the server's sources and the platform packages of the agent CLIs (`@anthropic-ai/claude-agent-sdk-*`,
  `@openai/codex-*`; `claude-agent-sdk` and `codex` stay, the app runs the CLI the person installed), fails if any folder
  of the staged server still matches those patterns at any depth, prints the server's size and loads `better-sqlite3` with
  the toolchain's Node.js as a check.
- `smoke-server.mjs` (logic in `scripts/lib/smoke.mjs`) starts the staged server with the toolchain's Node.js on a free
  port and a temporary `DATA_DIR`, waits for `GET /health` and stops it; `desktop.yml` runs it before `electron-builder`.
- Icons: `branding/arc.svg` is the source; `scripts/build-icons.mjs` (Resvg from the web package) writes `icon-mac.png`
  (824 px square centered in 1024), `icon.png`, `trayTemplate.png`, `trayTemplate@2x.png` and `tray.png` into
  `packages/desktop/build/`, committed (`.gitignore` excepts these PNGs; `build/resources` stays ignored).
- `electron-builder.yml` copies `build/resources` as one `extraResources` tree: electron-builder drops a `node_modules`
  folder at the root of a copied folder, so the server cannot be an entry of its own. It holds the fuses (`runAsNode`,
  node options and inspect arguments off, only load from asar, asar integrity and cookie encryption on), the targets of
  each platform and the GitHub `publish` feed. Signing comes only from environment variables: `CSC_LINK` and
  `CSC_KEY_PASSWORD` (the Developer ID Application `.p12`) and, to notarize, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`
  and `APPLE_TEAM_ID`. The Mac app runs the hardened runtime with `packaging/entitlements.mac.plist` (JIT, unsigned
  executable memory, no library validation), for the bundled Node.js and the server's native modules.
- `.github/workflows/desktop.yml` and `docs/build-and-release.md` describe the release builds.

## Updates

`src/update/` keeps electron-updater behind `IAppUpdatePort` (`check`, `download`, `install`, events).

- `createAppUpdate` returns the electron-updater adapter only for a packaged app that can replace itself: macOS, Windows
  and a Linux AppImage (`APPIMAGE` set). The app run from source and the `deb` get `UnsupportedAppUpdateAdapter`.
- The adapter turns `autoDownload`, `autoInstallOnAppQuit` and `allowDowngrade` off and `allowPrerelease` from the
  `prereleases` preference.
- `AppUpdateWorkflow` checks at launch, every 4 hours and on resume from sleep, downloads a newer version by itself and
  then reports `ready`. It installs only when `install()` is called from the tray's "Restart to update": a restart ends
  the turns in progress, so it is the person's choice. `prepareInstall` releases the single-instance lock and closes the
  server; a failure relaunches the app and opens the releases page. Outside Applications on macOS the offer is "Move to
  Applications".

## Checklist

- [ ] No new `electron`, `child_process` or `fs` import outside `main.ts` and the thin adapters.
- [ ] Every new file has a spec and the package stays at 100% lines, statements and functions.
- [ ] Nothing writes the token to a log, a command line or an environment variable.
