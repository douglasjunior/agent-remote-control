---
name: desktop
description: >
  The Electron desktop app in packages/desktop: the main process that supervises the server as a child process (fork,
  restart with backoff, shutdown with a deadline, process tree kill), the server output log, the port kept between
  starts, the projects folder chosen on the first launch, the renderer (Rsbuild build of packages/web-app, the app://arc
  protocol, the Rsbuild dev server), the preload bridge window.arcDesktop, the main window and its startup screens, the navigation guard, the renderer's Content-Security-Policy,
  the application menu, the tray, start at login, single instance, preferences, the fatal error reporter, pnpm dev:desktop,
  the packaging (Node.js download, staging, electron-builder, fuses), the Microsoft Store package and its submission
  to the Store, and the updates (electron-updater, and the Store catalog for a Store package). Use when touching
  packages/desktop, how the app starts or stops the server, how the window reaches the server, how it is packaged or
  released, or how it updates.
---

# Desktop app

> **Maintaining this skill**
>
> Update this document whenever a rule described here changes: how the server is started and stopped, what the app
> passes to it, how the window is secured or signed in, the tray, the preferences or the layout of the package. A
> refactor that keeps the described behaviour leaves it alone.

The app is an Electron shell around the server that Docker and `pnpm dev` also run. The main window is a standard
renderer: `src/renderer/` (`index.html`, `main.tsx`) renders the app of `packages/web-app` and connects to the server over
a WebSocket at the address the main process gives it through the preload script. The server still serves the build of
`packages/web` on its port for other devices.

## Layout and testing

- `src/main.ts` is the only file that imports `electron` and builds real windows, dialogs, the tray and the fork. It
  holds wiring and no logic, and is outside the tests. Every other file receives Electron, `child_process` and file
  system access through its constructor or a small interface (`IFolderFileSystem`, `IServerLauncher`, `ITray`,
  `IAppWindow`, `IDesktopDialogs`), so Rstest covers it with fakes and no `rs.mock`.
- `pnpm lint` keeps the main process and the renderer apart: neither imports the other's files, and the preload bridge
  contract they share lives in `@agent-remote-control/protocol/desktop-api`. The package never imports `server`.
- Fakes shared by specs live in `testing/` folders (`FakeServerLauncher`, `ManualTimers`, `FakeAppWindow`).
- Specs wait on `rs.waitFor`, never on real timers; the supervisor takes its timers as `ITimers`.
- `src/windows/main/` holds the CommonJS preload, a plain file. `scripts/copy-assets.mjs` copies it and the tray icons (from `build/`) into `dist` after `tsc` (TypeScript 6, like
  `protocol`; `build:main`). `rsbuild build` (`rsbuild.config.ts`) builds the renderer into `dist/renderer`; `build` runs both.
  Type checking uses TypeScript 7: `pnpm ts` checks the main process with `tsconfig.json` and the renderer with
  `src/renderer/tsconfig.json` (bundler resolution, JSX, DOM).
- Imports of `@agent-remote-control/protocol` resolve to its build at runtime, so `protocol` is built first.
  `pnpm dev:desktop` builds protocol, server, web and the main process, starts the Rsbuild dev server of the renderer on
  `127.0.0.1:5174` (`ARC_DEV_RENDERER_PORT`, `strictPort`), then runs Electron with `ARC_DEV_NODE` set to the Node.js that
  runs the script and `ARC_DEV_RENDERER_URL` set to the dev server: the window loads it, with hot reloading, and the
  dev origin joins `app://arc` in the server's allowed origins, the navigation guard and the permission policy.
  `import.meta.env.DEV` loads `react-grab` in the renderer (never in a production build); the View menu's "Toggle React
  Grab" (development only) flips `localStorage` `arc:react-grab-disabled` through the preload and reloads.
  The dev server compiles everything up front (`dev.lazyCompilation: false`): an import compiled on demand rebuilds
  during the window's first load, and its hot update can reload the page and abort that load.
  `scripts/sign-dev-electron.mjs` (postinstall) signs the development `Electron.app` ad hoc on macOS. A run from source
  on macOS passes `use-mock-keychain` to Chromium (`chromiumSwitches`, before ready), so development never touches the
  keychain. A packaged app cannot: the `enableCookieEncryption` fuse makes Chromium keep its key in the keychain item
  "ARC Safe Storage", and macOS lets an app read an item without asking only when its code signature matches the one that
  created it. A release signed with the same Developer ID certificate on every build matches, so it asks once (or never).
  An ad hoc signature is the hash of that build, so each new build is a stranger to the item and asks again: expect the
  prompt when verifying a locally packaged app.

## The server process

- `resolveAppLayout` decides the files: in development the builds of the sibling packages and `ARC_DEV_NODE` (or `node`),
  installed `<resources>/server/dist/main.js`, `<resources>/web` and `<resources>/node/bin/node`. The bundled Node.js
  runs the server and, through `process.execPath`, the ACP bridges; it is on no `PATH`, so the projects, the preview and
  the agents' commands use the machine's Git, Node.js and pnpm (the requirements the first run and Settings › General check).
- `buildServerLaunch` is the whole configuration of the server, passed as environment variables: `ARC_ENV_FILE` empty (no
  `.env`), `DATA_DIR` (`<userData>/data`), `WORKSPACE_DIR`, `PORT`, `WEB_ENABLED=true`, `WEB_ALLOWED_ORIGINS` (the
  renderer's origins, so the server accepts their WebSocket), `ARC_APP_MANAGED_SETTINGS`, `HOST` (`127.0.0.1`, the
  app's default: Settings › Network opens the server to the network, and is the only LAN switch), `WEB_STATIC_DIR` and, when
  installed, `ARC_RESOURCES_DIR` (the projects folder may not be inside it). The access token is never an argument or a variable.
- `APP_MANAGED_SETTINGS` (`server-launch.ts`: `WORKSPACE_DIR`, `PORT`, `WEB_ENABLED`, `WEB_ALLOWED_ORIGINS`) travels as
  `ARC_APP_MANAGED_SETTINGS`: the server uses the app's values whatever was saved, the settings page shows them read-only
  (source `app`) and refuses a change, so a value saved there cannot leave the window outside the renderer's policy or
  the server's origins, nor give the projects folder a second owner. `buildServerLaunch` passes a value for each.
- `ForkServerLauncher` calls `child_process.spawn` on the bundled Node.js with the server entry and `stdio: ['ignore',
  'pipe', 'pipe', 'ipc']` (`fork` throws once the `runAsNode` fuse is off), `windowsHide` and `detached` off Windows, which makes the server the leader of a process group.
- `ServerSupervisor` parses every message with `serverToAppMessageSchema` and drops what does not parse:
  - `ready` tells `ServerOutput` to hide the token and starts a 60 s timer; the failure count resets only when the
    timer ends with the server still up, so a server that crashes soon after `ready` keeps counting. `notify` reaches
    the subscribers. `restart` stops the server and starts it again with the configuration as
    it is then. `activity` sets `runningTurns`, the turns the current server runs (0 until it reports, and again once
    it is being stopped or crashed); it reaches no subscriber.
  - A crash emits `down` and restarts after 1 s, 5 s and 30 s; the fourth crash emits `failed`, and `retry()` starts again.
  - `close()` emits `closing` once, sends `shutdown`, waits up to 10 s for the exit, then ends the process tree (`killProcessTree`: `kill(-pid)`
    off Windows, `taskkill /PID <pid> /T /F` on Windows). A server that missed the deadline is killed while alive on
    every platform. After an exit (clean or a crash) the tree is ended only where `killsAfterExit` is true (not
    Windows): `taskkill /T` needs the live parent, and its pid may belong to another process by then, so what a server
    leaves behind after exiting on its own survives on Windows.
- `ServerOutput` keeps the last 200 lines for the error screen and appends every line to `<DATA_DIR>/logs/server-output.log`
  (rotating at 5 MB to `.log.1`). The output must not hold the token. It holds no terminal colors: the server's logger
  colors only a terminal (see the logging skill).
- `Shutdown` handles `before-quit` once: it prevents the quit, runs `supervisor.close()`, then `app.exit(0)`. Closing the
  last window does not quit; the tray keeps the app alive.

## First launch, port and folders

- `Bootstrap.run` order: port, the main window (it shows the startup screens), projects folder, "starting" state, `supervisor.start()`.
  Opened at sign-in (the `openedAtLogin` dependency, read in `run` since macOS knows it only once the app is ready) it
  skips the window: the app starts in the tray, and the window opens only when the startup asks a question or fails
  (`StartupScreen` brings it forward), or when the person opens it.
- Projects folder: asked on a startup screen of the renderer (suggested `~/ARC Projects`, "Choose another folder…" opens the directory
  dialog) until `ProjectsFolder.check` returns no `problem`; a `warning` (cloud-synced folder, long Windows path) needs the
  person's confirmation. A saved folder that no longer exists is reported on the "missing folder" screen before the server starts.
  `Bootstrap.changeProjectsFolder()`, the tray's "Change…" and Settings › General's "Change…" (`changeSetting('WORKSPACE_DIR')`
  of the bridge, through `Bootstrap.changeSetting`), runs the same check, restarts the server and says the old projects stay.
  The preference is the one owner of the folder: the server takes it as `WORKSPACE_DIR`, which the app manages.
- Port: `PortPicker` probes with `probePort` (bind and release) on `127.0.0.1` (`SERVER_LOOPBACK`, the address the
  renderer reaches) and keeps every port it picks as `serverPort` in the preferences. `pick()` returns that port while
  it is free and a free port the system chooses otherwise (first launch, or another program took it), so the LAN links
  of Settings › Network and their QR codes survive restarts; `pickNew()` always takes a free one. `Bootstrap` calls
  `pick()` before the first start and `pickNew()` or `pick()` after a crash (`down`) and before "Try again": a server
  that exited before `ready` may have failed to listen on a port taken on another address it listens on (Settings ›
  Network opens it to the network), which the loopback probe cannot see, so it gets a new port; one that exited after
  its `ready` keeps its port. A restart (`stopping`) counts the next server as not ready yet. `launch` passes `PortPicker.current`
  as `PORT`. The renderer's origin is `app://arc`, which does not depend on the port, and each `ready` sends the
  renderer the address. The renderer's policy names
  the port (below), so the first pick comes before the window loads, and a later pick that differs from the previous one
  loads the page again (`MainWindow.reload`).
- `preferences.json` in the user data folder (`Preferences` over `JsonPreferencesFile`): `projectsFolder`, `startAtLogin`, `trayNoticeShown`, `language` (`en`, `pt` or `es`; absent until the person chooses one), `serverPort` (the port the server was given last). An unreadable file means the defaults; unknown keys, an unsupported language and a `serverPort` that is not a port are dropped.

## Window and renderer

- `mainWindowOptions(preload)`: `contextIsolation`, `sandbox`, no `nodeIntegration`, and the preload
  `windows/main/preload.cjs` (CommonJS, sandboxed, so it loads no module of the app and repeats the channel names of
  `@agent-remote-control/protocol/desktop-api`). `mainWindowOptions(preload, dark)` also sets `backgroundColor` to the
  app's `--background` of the system theme (`nativeTheme`), so no other color shows before the page paints.
- The window is shown at once and there is no other window. `StartupScreen` (`src/startup/`) keeps what the renderer waits
  for or asks as a `DesktopStartupState` (`starting` with a note, `choose-folder`, `missing-folder`, `error` with the last
  output lines, `closing`, `ready`), publishes it through `DesktopBridge.setStartup` and `ask` resolves with the action the person
  presses (`use-suggested`, `choose-folder`, `try-again`, `open-logs`; `quit` calls `app.quit` itself; anything else is
  dropped). A question or an error brings the window forward; `hide()` publishes `ready`. The screens are in `web-app`
  (`DesktopStartupScreen`).
- The supervisor's `closing` (a quit, or `prepareInstall` before an update restart) makes `Bootstrap` log `Server closing`,
  give the bridge `null` and show the `closing` screen, which locks the app while the server and its agents stop (up to
  the shutdown deadline); it does not bring the window forward.
- The title bar reads `<page title> — <projects folder>` (`windowTitle`: the home folder as `~`, the full path on Windows).
  `MainWindow` stops the default `page-title-updated`, keeps the page's title and sets the combined one; on macOS it also
  sets `setRepresentedFilename(folder)`. Saving the folder (the first-launch choice and
  `changeProjectsFolder`) updates the title too.
- The renderer page has a `Content-Security-Policy` (`rendererContentSecurityPolicy`): sent as a header by the `app://`
  handler and by the Rsbuild dev server (`server.headers`); `script-src 'self'`, so the theme script is the file
  `packages/web-app/public/theme-init.js` (the `server.publicDir` of `rsbuild.config.ts`, shared with the browser entry); connections and images only to the server's port on the loopback address (`rendererContentSecurityPolicy(development, port)`,
  built at each request from `PortPicker.current`; the Rsbuild dev server, which starts before any port is picked, allows
  any loopback port) and `frame-src http://127.0.0.1:*` for the preview iframe (the desktop connection is a WebSocket, so previews are the proxy's, never the remote preview origin). The
  development policy also lets react-grab reach its version check and font. `ARC_DEV_RENDERER_URL` is read only when the
  app is not packaged. `ARC_USER_DATA_DIR` points a test run at another user data folder.
- Packaged, the window loads `app://arc/`. `main.ts` calls `protocol.registerSchemesAsPrivileged` (`standard`, `secure`,
  `supportFetchAPI`) before ready and `protocol.handle('app', …)` answers with `resolveRendererFile`: files of
  `dist/renderer` inside the asar (served with `net.fetch` of the `file:` URL), `index.html` for an address with no file
  extension (the router takes over), 404 for a missing asset, and 404 for a path that leaves the folder (`..`, encoded
  separators, a NUL, an absolute Windows path) or another host.
- `window.arcDesktop` (`IArcDesktopApi`, exposed by `contextBridge`): `address()` (`{ url:
  'ws://127.0.0.1:<port>', token }` or `null` while the server is down), `onAddressChange`, `onNavigate`, `onShare`, `updateState()`,
  `onUpdateState`, `installUpdate()`, `startupState()`, `onStartupState`, `startupAction(action)`,
  `changeSetting(key)` (a key of `DESKTOP_CHANGEABLE_SETTINGS`, `WORKSPACE_DIR`; anything else is dropped), `reportConnected()`, `language()`, `setLanguage(language)`, `microphone()` (`{ state, system, opensSettings }`: the permission the main process reads, `granted`, `denied`, `not-determined` or `unrestricted`, the system the app runs on, `macos`, `windows` or `linux`, and whether its settings open; `ipcRenderer.invoke`) and `openMicrophoneSettings()` (the adapter's fixed address; `opensSettings` is whether the adapter has `openSettings`, which the Linux one lacks). The preload reads the initial state with one synchronous
  `desktop:init` message. `DesktopBridge` (main process) answers every request only for the main window's web contents
  (`event.sender.id`) showing a page whose origin is one of the renderer's (`event.senderFrame.url`). The bridge opens
  no address for the page: a page that renders agent markdown gets no way to start the system browser beyond the
  navigation guard's. `preload.spec.ts` checks that the preload names exactly the `DESKTOP_*_CHANNEL` channels of the
  protocol, since the sandboxed preload cannot import them.
  The token travels only through this bridge: no URL, no `localStorage`, no log.
- `Bootstrap` gives the bridge the address at every `ready` (the renderer follows a restart by itself) and `null` on
  `stopping` (a restart the server or the tray asked for), `down` and `failed`, since another program may take the port; the
  renderer shows the "starting" or the error screen until the next `ready`. When the server keeps failing the screen offers
  "Try again", "Choose another folder…", "Open the log folder" and "Quit". `desktop.log` records, with timestamps, `Window
  shown` (once its page loaded or failed to), `Starting the server`, `Server ready on port N` and `Renderer connected to
  the server` (the renderer calls `reportConnected()` at its first authenticated connection), so the time to connect
  reads off the log.
- Notification clicks call `openWindow(path)`: a new window loads `<app url><path>` (also while the server is down: the startup screen covers it), an open one
  receives `desktop:navigate` and the renderer navigates with its router (`useHostNavigation`). The tray's "Open on
  another device" calls `openShare()` (`MainWindow.share`): a new window loads `/?share=1`, an open one receives
  `desktop:share` and the share dialog opens over the page it shows, sharing the conversation it shows. No script is executed in
  the page.
- `NavigationGuard` listens to `will-frame-navigate` and `will-redirect` and acts on the main frame only: it stops any origin but `app://arc` (and the dev server's) and opens it in the browser. Subframes are governed by the Content-Security-Policy: the renderer's `frame-src` holds its own iframes to the preview proxy's loopback address, and the frames nested in the user's preview app (a video or map embed) belong to that app and load freely. It also
  denies every `window.open` and every `<webview>` (`will-attach-webview`); `MainWindow.show` accepts only paths that start with one `/` not followed by `/` or `\`; `http` and `https` addresses go to `shell.openExternal`, nothing else is opened. `main.ts` hands every address (the window's guard and the release page of the update workflow) to one function, `openInSystemBrowser`, which logs a failure to `desktop.log` without the address, since a preview address carries a ticket.
  `PermissionPolicy`
  (set on the default session's request and check handlers) grants only `media` for the microphone alone and
  `notifications`, and only to those origins. A request for the microphone (`decide`) also needs the system's permission
  (`IMicrophonePermission`, `src/microphone/`, one adapter per system that `createMicrophonePermission` picks by `process.platform`): `MacMicrophonePermission` reads `systemPreferences`, asks macOS while undecided and opens System Settings; `WindowsMicrophonePermission` reads it, leaves an undecided permission to Windows (which asks when the recording starts) and opens the privacy settings; `LinuxMicrophonePermission` has no system permission and allows. A refusal denies the page, and a failure to read or ask the system is logged and denies it too, since a recording without that permission is silence on macOS, which speech recognition turns into a made-up word ("you"). The composer reads the same permission before recording and says where to allow it. `originOf` writes an origin as scheme and host, because `URL.origin` is
  `null` for `app://`.
- The renderer's entry builds its host with `createDesktopApp(window.arcDesktop)` (`web-app`'s `host/desktop-host.ts`;
  `src/renderer/env.d.ts` declares the bridge): the components read it through `useHost` (see the web-app skill), so
  "Notify me on this device" is hidden, the connection is `DesktopServerConnection` (which never asks for a token: a
  refused one waits for the next address), previews reach the server's host, and a toast shows the update offer.
- Native notifications: `Notifications` turns the server's `notify` into an Electron `Notification` unless
  `MainWindow.showsConversation` (focused, not minimized, path `/c/<id>`). `main.ts` sets, for Windows toasts,
  `app.setAppUserModelId('work.douglasjunior.arc')`.
- Once the single-instance lock is held, `removeRetiredFiles` deletes what earlier versions kept in the user data folder and nothing reads (the
  `corepack` cache of a bundled pnpm).
- `main.ts` sets `userData` before anything reads it: `<appData>/Agent Remote Control` packaged, `<appData>/Agent Remote Control Dev` from source (never `ARC`: on the case-insensitive file systems of macOS and Windows that is the Arc browser's folder)
  (`userDataFolder`).
- The application menu (`buildAppMenu`) has the standard edit, view and window items, and the application menu on macOS; every item keeps its role and carries a label from the `Translator`.
- Language: the main process translates its own texts (menu, tray, dialogs, tray notice, fatal error box, native notifications) with `src/i18n/translator.ts`, in the language of the `language` preference or the first supported system language. The renderer chooses it (`setLanguage`), the main process saves it and rebuilds the menu and the tray. States that name a reason reach the renderer as codes (`DesktopStartingNote`, `DesktopFolderProblem`) and each side writes the text. The [i18n](../i18n/SKILL.md) skill holds the rules.
- The tray icon is `trayTemplate.png` (with `@2x`) on macOS and `tray.png` elsewhere (`trayIconFile`).
- `MainWindow.show(path)` takes only an app path: one slash that no second slash or backslash follows, no control characters (URL parsing strips tabs and newlines, so `/\t/host` would become `//host`), and an address that resolves to the app's own origin; anything else opens the root.
- The tray offers Open ARC, Open on another device (the share dialog over the open page), Projects folder (Open, Change…), Start at login
  (a checkbox), the app's version (`app.getVersion()`, disabled) and Quit ARC, with the update action above them when one is ready (`createTray` returns `setUpdateOffer`;
  one label per `DesktopUpdateAction`).
- Every dialog of the app (`createDialogs` and the restart confirmation in `main.ts`) opens over the main window and modal
  to it: `MainWindow.dialogOwner()` shows the window (making one when it is closed), restores and focuses it, and returns
  it at once, without waiting for its page (a native dialog needs the window only, and a page that failed to load must
  not stop the dialogs), so a question from the tray is seen too. Every load of the window (a new window, `reload`)
  reports its failure once, where it happens, through `onLoadFailed` (`desktop.log` in `main.ts`): the window stays,
  blank, and nothing that waits for the page receives the error. A load that a newer one replaced (a `reload` for a new
  port) or whose window closed rejects with `ERR_ABORTED` and is not reported; `show` and `reload` wait for the latest
  load. `MainWindow` is generic over its window, so `main.ts` gets the `BrowserWindow` back without a second owner of
  the window.
- Closing the window keeps the page it showed, path, query and hash (`IAppWindow.onClose`, before the page goes); the
  next window opens there unless `show(path)` names another.
- Start at login: `LoginItem.apply(preference)` runs at every launch and when the tray switch changes; only a packaged app
  registers itself, and not one from the Microsoft Store (`process.windowsStore`: `app.setLoginItemSettings` has no effect in
  MSIX), whose switch is unavailable. macOS and Windows use `app.setLoginItemSettings({ openAtLogin, args:
  [LOGIN_ARGUMENT] })` (`--opened-at-login`; macOS ignores `args`); Linux writes or removes
  `$XDG_CONFIG_HOME/autostart/arc.desktop` (default `~/.config/autostart`) that starts `$APPIMAGE` or the executable with
  `LOGIN_ARGUMENT`. `openedAtLogin` reads that
  argument on Windows and Linux and `app.getLoginItemSettings().wasOpenedAtLogin` on macOS (set from the launch event
  of a login item; verify it by hand on a recent macOS when the login item changes).
- Linux: the first time the window closes (not while quitting) `TrayNotice` shows a notification that ARC keeps running in
  the tray, once (`trayNoticeShown`).
- A second launch shows the window of the running app (`claimSingleInstance`). A fatal error is logged to
  `<DATA_DIR>/logs/desktop.log`, shown once in a dialog and ends the app with code 1 (`FatalErrorReporter`).

## Packaging

`pnpm package:desktop` runs, in `packages/desktop`: `scripts/fetch-node.mjs`, `scripts/stage-resources.mjs`, the build
(main process and renderer into `dist`, which the asar holds) and `electron-builder --publish never`. Everything lands in `build/resources` (ignored by git), laid out as `resolveAppLayout`
expects: `server/dist/main.js`, `web/` and `node/bin/node` (`node.exe` on Windows) with `node/LICENSE`.

- The logic of both scripts is in `scripts/lib/*.mjs` and takes `fetch`, the file system and process runners as `deps`; the
  specs cover it with fakes. The `.mjs` entry files only wire the real ones and are outside the tests.
- Every script that runs pnpm (`scripts/dev.mjs` at the root, `dev.mjs` and `stage-resources.mjs` here) takes the command from
  `pnpmInvocation` in the root `scripts/lib/pnpm.mjs`: `pnpm` elsewhere, and on Windows `pnpm.cmd` through a shell, with the
  arguments quoted for `cmd.exe`. It finds pnpm on the PATH, as Corepack and the installer put it, so the scripts work run
  through pnpm or straight with `node`. The root `dev.mjs` ends each child's tree with `killProcessTree`
  (`scripts/lib/process-tree.mjs`: the process group elsewhere, `taskkill /T /F` on Windows). Both are specified by
  the `scripts` test project (`scripts/rstest.config.ts`).
- `fetch-node.mjs` (logic in `scripts/lib/node-runtime.mjs`) takes the version from `.node-version`, verifies the archive
  against the release's `SHASUMS256.txt` (no checksum is written in the repository) and keeps only the executable and
  `LICENSE`: npm and Corepack stay out, since nothing but the server and the bridges runs this Node.js.
  `app-layout.spec.ts` checks that `resolveAppLayout` runs the file `bundledNode` names. A Microsoft
  Store package keeps it under `WindowsApps`, whose programs a process outside the package may not run, which is one
  more reason it is on no `PATH`.
- `stage-resources.mjs` builds protocol, server and web, runs `pnpm deploy --prod --config.node-linker=hoisted` with the
  bundled Node.js first on the `PATH` (so `better-sqlite3` is the binary of that runtime), copies `dist`, `templates` and
  the web build, removes the server's sources and the platform packages of the agent CLIs (`@anthropic-ai/claude-agent-sdk-*`,
  `@openai/codex-*`; `claude-agent-sdk` and `codex` stay, the app runs the CLI the person installed), fails if any folder
  of the staged server still matches those patterns at any depth, prints the server's size and loads `better-sqlite3` with
  the bundled Node.js as a check.
- `smoke-server.mjs` (logic in `scripts/lib/smoke.mjs`) starts the staged server with the bundled Node.js on a free
  port and a temporary `DATA_DIR`, waits for `GET /health` and stops it; `desktop.yml` runs it before `electron-builder`.
- Icons: `branding/arc.svg` is the source; `scripts/build-icons.mjs` (Resvg from the web package) writes `icon-mac.png`
  (824 px square centered in 1024), `icon.png`, `trayTemplate.png`, `trayTemplate@2x.png`, `tray.png` and the Store tiles
  (`build/appx/`) into `packages/desktop/build/`, committed (`.gitignore` excepts these PNGs and `build/appx`; `build/resources` stays ignored).
- `electron-builder.yml` copies `build/resources` as one `extraResources` tree, filtered to `node`, `server` and `web` so
  nothing else a local build left there ships: electron-builder drops a `node_modules` folder at the root of a copied
  folder, so the server cannot be an entry of its own. It holds the fuses (`runAsNode`,
  node options and inspect arguments off, only load from asar, asar integrity and cookie encryption on), the targets of
  each platform and the GitHub `publish` feed. Windows lists the NSIS install under Installed apps as `ARC`
  (`nsis.uninstallDisplayName`), published by the `author` of the desktop `package.json`. Its uninstaller (`nsis.include`,
  `packaging/uninstaller.nsh`) also deletes the updater cache in `%LOCALAPPDATA%`, except when an install over an
  existing one runs it; the user data stays. Signing comes only from environment variables: `CSC_LINK` and
  `CSC_KEY_PASSWORD` (the Developer ID Application `.p12`) and, to notarize, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`
  and `APPLE_TEAM_ID`. The Mac app runs the hardened runtime with `packaging/entitlements.mac.plist` (JIT, unsigned
  executable memory, no library validation, for the bundled Node.js and the server's native modules; audio input, for
  the microphone, which macOS otherwise neither offers nor lists under Privacy › Microphone). The microphone question
  shows `NSMicrophoneUsageDescription` (English, in `mac.extendInfo`), translated by
  `packaging/mac-locales/<lang>.lproj/InfoPlist.strings` for `pt_BR` and `es` (the Mac `extraResources`).
- Microsoft Store: the `appx` section of `electron-builder.yml` (the Partner Center identity; version `<major>.<minor>.<patch>.0`,
  `runFullTrust` always added) is built only by `electron-builder --win appx --x64` on Windows, never through `win.target`, and
  unsigned (the Store signs it). The tiles in `build/appx/` come from `build-icons.mjs` (`storeIconRenders`), committed. The
  `store` job of `desktop.yml` uploads `arc-microsoft-store`. On a release that is not a pre-release, after `store` and
  `publish`, the `store-submission` job zips it and runs `scripts/submit-to-store.mjs` (logic in
  `scripts/lib/store-submission.mjs`, `fetch`, file reading, sleep and clock injected): Store submission API with the token
  that `az account get-access-token` gives after `azure/login` signs in as the Entra application
  `PARTNER_CENTER_TENANT_ID`/`PARTNER_CENTER_CLIENT_ID` through its federated credential for the `microsoft-store`
  environment, no client secret (the job has `environment: microsoft-store` and `id-token: write`; the script reads
  `PARTNER_CENTER_ACCESS_TOKEN`),
  delete the pending submission (one made or edited in Partner Center, which the API cannot delete, fails the job with
  what to do), create one (a copy of the last published), mark its packages `PendingDelete`, add the `.appx` as
  `PendingUpload` and set `targetPublishMode: Immediate` (published once certified, whatever the copy had), update,
  upload the ZIP to the SAS URL, commit and poll while `CommitStarted` (30 minutes at
  most; a failed status throws the reported errors). It never logs the token or the upload URL. Without the two
  secrets the job skips with a notice; with one of them it fails. `docs/build-and-release.md` covers the identity,
  local tests, the submission and the Partner Center setup.
- `.github/workflows/desktop.yml` and `docs/build-and-release.md` describe the release builds. A push to a branch that
  changes the packaging, and `workflow_dispatch`, build test installers, signed but not notarized; only a published
  release is notarized.

## Updates

`src/update/` keeps the updates behind `IAppUpdatePort` (`delivery`, `check`, `download`, `install`, events). The
`delivery` says how a newer version reaches the installation: `none`, `download` (the app downloads it and installs it on
a restart) or `store` (the Microsoft Store installs it).

- `createAppUpdate`: the app run from source, a build that is not a release and a Linux run outside an AppImage
  (`APPIMAGE` unset) get `UnsupportedAppUpdateAdapter` (`none`). A release build is one whose `package.json` has
  `arcRelease: true` (`isReleaseBuild`, `update/release-build.ts`), which `desktop.yml` passes as
  `--config.extraMetadata.arcRelease` only on a release event: the other builds keep the update feed their packaging is
  checked against but never replace themselves. A Microsoft Store package (`process.windowsStore`) gets
  `MicrosoftStoreAppUpdateAdapter` (`store`); macOS, Windows and a Linux AppImage get the electron-updater adapter
  (`download`). An installation that gets none logs `Updates are off: <reason>` there.
- `MicrosoftStoreAppUpdateAdapter` reads the public Store catalog
  (`displaycatalog.mp.microsoft.com/v7.0/products?bigIds=9NQPBTZB29N2&market=US&languages=en-us`, through `net.fetch`),
  takes the highest version among the `PackageFullName`s whose identity name is the app's
  (`<name>_<major>.<minor>.<patch>.0_<arch>__<publisher id>`), and emits `available` when it is above `app.getVersion()`.
  The request has a 30 s deadline (`deadline`, `AbortSignal.timeout`): a stalled one would hold the workflow in `checking`
  and skip every later check. A refused or timed-out request, an unexpected shape or no package of the app fails the
  check, which the workflow logs as one line.
  `install()` opens `ms-windows-store://pdp/?productid=9NQPBTZB29N2`. The product id and the identity name are constants
  of the adapter; its spec reads them from `electron-builder.yml` (`appx.identityName`) and `desktop.yml` (`STORE_ID`),
  so they cannot drift.
- The adapter turns `autoDownload`, `autoInstallOnAppQuit`, `allowDowngrade` and `allowPrerelease` off: only releases
  are offered, also to an app installed from a pre-release.
- `AppUpdateWorkflow` logs each step to `desktop.log`: `Checking for updates`, then `No update available`, `Update <v>
  found, downloading` (`available in the Microsoft Store` for the `store` delivery) and `Update <v> downloaded`, a failure
  as one line, and `Restarting to install update <v>`. The electron-updater adapter sets the updater's `logger` (its
  default is the console, which a packaged app shows to no one) and passes the first line of its warnings and errors to
  `desktop.log` (`electron-updater warning: …`, `electron-updater error: …`: mostly what no event carries, such as a
  differential download that falls back to the full file; on macOS a native error is also a warning before its event),
  not its info lines, which repeat the workflow's steps. It removes the updater's own `error`
  listener, which logs every `error` event with its stack: the workflow logs that failure.
- `AppUpdateWorkflow` checks at launch, every 4 hours and on resume from sleep (every delivery but `none`), downloads a
  newer version by itself and then reports `ready` with the action `restart` (the bridge and the tray show the offer). For
  the `store` delivery a version found is `ready` at once with the action `store`: nothing downloads, and `install()` opens
  the Store page without a confirmation (nothing restarts), logging a failure to open it; the offer stays until the next
  launch. It installs only when `install()` is called from the tray's offer or the renderer's `installUpdate()`, and
  only after the person confirms the native dialog when turns are running (`runningTurns`, read from
  `ServerSupervisor.runningTurns` at the click; `confirmRestart(version, runningTurns)`: "Restart now" or "Later"), which
  says in how many conversations agents are working (a plural of the count), that they stop and that their squad offers to
  continue the interrupted work. With no turn running it restarts at once. One install at a time: a click while the
  dialog is open or the restart is under way does nothing. Once the restart starts the state is `installing`, which
  the bridge and the tray show as no offer. `prepareInstall` releases the single-instance lock and closes the
  server; a failure relaunches the app and opens the releases page. Outside Applications on macOS the offer is "Move to
  Applications".
- The AppImage also carries update information for AppImageUpdate, Gear Lever and AppManager. The
  `artifactBuildCompleted` hook of `electron-builder.yml` is `scripts/prepare-appimage-updates.mjs` (logic in
  `scripts/lib/appimage-updates.mjs`, file reads and writes, the block map and the process runner injected); it acts
  on the `appImage` target only. It writes `gh-releases-zsync|<owner>|<repo>|latest|<file>.zsync` (the first feed of
  `appImage.publish`, else `linux.publish`, else `publish`, which must be GitHub; a file name holding the version is
  refused) NUL-padded into the `.upd_info` section of the runtime, found through the ELF section headers (little-endian,
  32 or 64 bits), and fails when the section is missing or too small. It then cuts the block map electron-builder
  appended (it covers the bytes before the write), appends a new one and puts its update info in `event.updateInfo`:
  electron-builder emits `artifactCreated` with the same event after the hook, and `latest-linux.yml` is written from
  it. Last, `zsyncmake -u <file>` writes `<file>.zsync` next to the AppImage, so building the AppImage needs zsync.
  The block map comes from electron-builder's internal `app-builder-lib/out/targets/differentialUpdateInfoBuilder.js`,
  loaded from electron-builder's own copy, in `scripts/lib/electron-builder-blockmap.mjs` only (the layout: deflated
  map, then its length as a big-endian 32-bit integer); its spec runs the real one on a temporary file. On Linux,
  `desktop.yml` installs `zsync`, runs `scripts/verify-appimage.mjs` after packaging and uploads the `.zsync` with the
  AppImage. The check (`scripts/lib/appimage-verification.mjs`) compares the runtime's `--appimage-updateinformation`
  (printed without FUSE; with `APPIMAGE_EXTRACT_AND_RUN` set the runtime runs the app instead) with what
  `electron-builder.yml` gives, the size, SHA-512 and `blockMapSize` of `latest-linux.yml` with the file, and the
  `Length`, `SHA-1` and `URL` of the `.zsync` header with the file.
- A build without `app-update.yml` (electron-builder writes it only for dmg and zip on macOS, NSIS and AppImage targets,
  not for `--dir`) reports `ENOENT ... app-update.yml`; the workflow logs that once as "Updates are off: this build has no
  app-update.yml (a development or unpacked build)".

## Checklist

- [ ] No new `electron`, `child_process` or `fs` import outside `main.ts` and the thin adapters.
- [ ] Every new file has a spec and the package stays at 100% lines, statements and functions.
- [ ] Nothing writes the token to a log, a command line or an environment variable.
