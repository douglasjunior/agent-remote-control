import {
  DESKTOP_APP_ORIGIN,
  DESKTOP_CHANGE_SETTING_CHANNEL,
  DESKTOP_CONNECTED_CHANNEL,
  DESKTOP_STARTUP_ACTION_CHANNEL,
  DESKTOP_INIT_CHANNEL,
  DESKTOP_LANGUAGE_CHANNEL,
  DESKTOP_MICROPHONE_CHANNEL,
  DESKTOP_MICROPHONE_SETTINGS_CHANNEL,
  DESKTOP_NAVIGATE_CHANNEL,
  DESKTOP_INSTALL_UPDATE_CHANNEL,
  DESKTOP_SHARE_CHANNEL,
  DESKTOP_TOGGLE_REACT_GRAB_CHANNEL,
} from '@agent-remote-control/protocol/desktop-api';
import { DEFAULT_LANGUAGE, languageFromPreferences } from '@agent-remote-control/protocol/ui-language';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, Notification, powerMonitor, protocol, session, shell, systemPreferences, Tray } from 'electron';
import electronUpdater from 'electron-updater';
import { execFile, spawn } from 'node:child_process';
import { readFileSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';


import { resolveAppLayout, userDataFolder } from './app-layout.js';
import { buildAppMenu } from './app-menu.js';
import { Bootstrap, IDesktopDialogs } from './bootstrap.js';
import { chromiumSwitches } from './command-line-switches.js';
import { DesktopBridge } from './desktop-bridge.js';
import { APP_USER_MODEL_ID } from './desktop-identity.js';
import { FatalErrorReporter } from './fatal-error-reporter.js';
import { folderProblemText, folderWarningText } from './i18n/folder-texts.js';
import { Translator } from './i18n/translator.js';
import { LoginItem, openedAtLogin } from './login-item.js';
import { createMicrophonePermission } from './microphone/microphone-permission.factory.js';
import { NodeAutostartFiles } from './node-autostart-files.js';
import { NodeFolderFileSystem } from './node-folder-file-system.js';
import { Notifications } from './notifications.js';
import { JsonPreferencesFile } from './preferences-file.js';
import { Preferences } from './preferences.js';
import { ProjectsFolder } from './projects-folder.js';
import { RENDERER_SCHEME, resolveRendererFile } from './renderer-files.js';
import { removeRetiredFiles } from './retired-files.js';
import { ForkServerLauncher } from './server/fork-server-launcher.js';
import { PortPicker, probePort } from './server/port-picker.js';
import { killProcessTree } from './server/process-tree.js';
import { RotatingLogFile } from './server/rotating-log-file.js';
import { buildServerLaunch } from './server/server-launch.js';
import { ServerOutput } from './server/server-output.js';
import { ITimers, ServerSupervisor } from './server/server-supervisor.js';
import { Shutdown } from './shutdown.js';
import { claimSingleInstance } from './single-instance.js';
import { StartupScreen } from './startup/startup-screen.js';
import { TrayNotice } from './tray-notice.js';
import { createTray, TrayController, trayIconFile } from './tray.js';
import { createAppUpdate } from './update/app-update.factory.js';
import { AppUpdateWorkflow } from './update/app-update.workflow.js';
import { IAutoUpdater } from './update/electron-updater-app-update.adapter.js';
import { isReleaseBuild } from './update/release-build.js';
import { rendererContentSecurityPolicy } from './windows/content-security-policy.js';
import { IAppWindow, mainWindowOptions, MainWindow } from './windows/main-window.js';
import { originOf } from './windows/origin.js';
import { PermissionPolicy } from './windows/permission-policy.js';


const RELEASES_URL = 'https://github.com/douglasjunior/agent-remote-control/releases/latest';

// Set by `pnpm dev:desktop`: the window loads the Rsbuild dev server of the renderer instead of the packaged files. A packaged app never trusts it.
const devRendererUrl = app.isPackaged ? undefined : process.env.ARC_DEV_RENDERER_URL;
const appUrl = devRendererUrl ?? DESKTOP_APP_ORIGIN;
const rendererOrigins = [DESKTOP_APP_ORIGIN, ...(devRendererUrl ? [originOf(devRendererUrl)!] : [])];

// Registered before the app is ready: the renderer's origin must be standard and secure for `fetch`, storage and WebSockets.
protocol.registerSchemesAsPrivileged([{ scheme: RENDERER_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

for (const name of chromiumSwitches(process.platform, app.isPackaged)) {
  app.commandLine.appendSwitch(name);
}

app.setName('ARC');
// Set before anything reads the user data folder, and before the single-instance lock, which lives in it. `ARC_USER_DATA_DIR` points a test run at a folder of its own.
app.setPath('userData', process.env.ARC_USER_DATA_DIR ?? userDataFolder(app.getPath('appData'), app.isPackaged));
// Toast notifications on Windows need the id.
app.setAppUserModelId(APP_USER_MODEL_ID);

const platform = process.platform;
const userData = app.getPath('userData');
const dataDir = join(userData, 'data');
const logsDir = join(dataDir, 'logs');
const layout = resolveAppLayout({
  isPackaged: app.isPackaged,
  platform,
  resourcesPath: process.resourcesPath,
  moduleDir: import.meta.dirname,
  developmentNode: process.env.ARC_DEV_NODE,
});

// The language of the menus, dialogs and notifications: the one the person chose in the app, else the system's.
const preferences = new Preferences(new JsonPreferencesFile(join(userData, 'preferences.json')));
const translator = new Translator(preferences.get().language ?? languageFromPreferences(app.getPreferredSystemLanguages()) ?? DEFAULT_LANGUAGE);

const desktopLog = new RotatingLogFile(join(logsDir, 'desktop.log'), 1024 * 1024);
const log = (text: string): void => desktopLog.append(`${new Date().toISOString()} ${text}\n`);

/** Hands an address to the system. A failure is logged with `what`, never the address, which can carry a preview ticket. */
function openExternal(url: string, what: string): void {
  shell.openExternal(url).catch(error => log(`Could not open ${what}: ${error instanceof Error ? error.message : String(error)}`));
}

function openInSystemBrowser(url: string): void {
  openExternal(url, 'the system browser');
}

const reporter = new FatalErrorReporter({
  log,
  showErrorBox: (title, content) => dialog.showErrorBox(title, content),
  exit: code => app.exit(code),
  translate: translator.t,
});
process.on('uncaughtException', error => reporter.report(error));
process.on('unhandledRejection', reason => reporter.report(reason));

let bootstrap: Bootstrap | undefined;
let quitting = false;

if (claimSingleInstance({
  requestSingleInstanceLock: () => app.requestSingleInstanceLock(),
  quit: () => app.quit(),
  onSecondInstance: listener => app.on('second-instance', listener),
}, () => void bootstrap?.openWindow())) {
  start();
}

function start() {
  // A second launch only hands its window to the first, so it leaves the retired files to that one.
  removeRetiredFiles(userData, path => rmSync(path, { recursive: true, force: true }));
  const timers: ITimers = { set: (callback, delayMs) => setTimeout(callback, delayMs), clear: handle => clearTimeout(handle as NodeJS.Timeout) };
  const output = new ServerOutput(new RotatingLogFile(join(logsDir, 'server-output.log')), () => new Date());
  const ports = new PortPicker(probePort, preferences);
  const supervisor = new ServerSupervisor({
    launcher: new ForkServerLauncher(spawn, process.env, platform),
    launch: () => {
      return buildServerLaunch({
        entry: layout.serverEntry,
        nodePath: layout.nodePath,
        dataDir,
        workspaceDir: preferences.get().projectsFolder!,
        port: ports.current,
        webStaticDir: layout.webDir,
        allowedOrigins: rendererOrigins,
        resourcesDir: layout.resourcesDir,
      });
    },
    output,
    killTree: pid => killProcessTree(pid, {
      platform,
      kill: (target, signal) => process.kill(target, signal),
      taskkill: args => new Promise<void>((resolve) => {
        execFile('taskkill', args, () => resolve());
      }),
    }),
    timers,
    killsAfterExit: platform !== 'win32',
  });

  const trayNotice = new TrayNotice({
    platform,
    preferences,
    isQuitting: () => quitting,
    show: (title, body) => new Notification({ title, body }).show(),
    translate: translator.t,
  });
  const mainWindow = new MainWindow(createMainBrowserWindow, openInSystemBrowser, {
    appUrl,
    navigateChannel: DESKTOP_NAVIGATE_CHANNEL,
    share: { channel: DESKTOP_SHARE_CHANNEL, path: '/?share=1' },
    home: homedir(),
    platform,
    onClosed: () => trayNotice.windowClosed(),
    onLoadFailed: error => log(`The window's page failed to load: ${error instanceof Error ? error.message : String(error)}`),
  });
  const microphone = createMicrophonePermission({
    platform,
    system: {
      status: () => systemPreferences.getMediaAccessStatus('microphone'),
      ask: () => systemPreferences.askForMediaAccess('microphone'),
    },
    openExternal: address => openExternal(address, 'the microphone settings'),
  });

  const bridge = new DesktopBridge({
    microphone,
    origins: rendererOrigins,
    changeSetting: key => void bootstrap?.changeSetting(key),
    startupAction: action => startup.handleAction(action),
    isWindowContents: contentsId => mainWindow.owns(contentsId),
    connected: () => bootstrap?.rendererConnected(),
    send: (channel, payload) => mainWindow.send(channel, payload),
    installUpdate: () => void updates.install(),
    language: () => translator.language,
    setLanguage: (language) => {
      preferences.update({ language });
      translator.setLanguage(language);
    },
  });
  const startup = new StartupScreen({
    publish: state => bridge.setStartup(state),
    showWindow: () => mainWindow.show(),
    quit: () => app.quit(),
  });
  const loginItem = new LoginItem({
    platform,
    isPackaged: app.isPackaged,
    windowsStore: process.windowsStore,
    setSystemLoginItem: (enabled, args) => app.setLoginItemSettings({ openAtLogin: enabled, args }),
    autostartFolder: join(process.env.XDG_CONFIG_HOME ?? join(homedir(), '.config'), 'autostart'),
    files: new NodeAutostartFiles(),
    executable: process.env.APPIMAGE ?? process.execPath,
    log,
  });
  loginItem.apply(preferences.get().startAtLogin);
  const folders = new ProjectsFolder({
    platform,
    home: homedir(),
    appFolders: [userData, process.resourcesPath],
    fileSystem: new NodeFolderFileSystem(),
  });

  bootstrap = new Bootstrap({
    preferences,
    folders,
    ports,
    supervisor,
    startup,
    mainWindow,
    bridge,
    dialogs: createDialogs(mainWindow),
    notifications: new Notifications({
      isSupported: () => Notification.isSupported(),
      create: (title, body) => {
        const notification = new Notification({ title, body });
        return {
          onClick: listener => notification.on('click', listener),
          onClose: listener => notification.on('close', listener),
          show: () => notification.show(),
        };
      },
      isShowingConversation: id => mainWindow.showsConversation(id),
      open: path => void bootstrap?.openWindow(path),
      log,
      translate: translator.t,
    }),
    output,
    openPath: path => void shell.openPath(path),
    logsDir,
    log,
    reportFatal: error => reporter.report(error),
    openedAtLogin: () => openedAtLogin(platform, process.argv, () => app.getLoginItemSettings().wasOpenedAtLogin),
  });

  const senderOf = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => ({ pageUrl: event.senderFrame?.url ?? '', contentsId: event.sender.id });
  ipcMain.on(DESKTOP_INIT_CHANNEL, (event) => {
    event.returnValue = bridge.init(senderOf(event));
  });
  ipcMain.on(DESKTOP_INSTALL_UPDATE_CHANNEL, event => bridge.installUpdate(senderOf(event)));
  ipcMain.on(DESKTOP_STARTUP_ACTION_CHANNEL, (event, action) => bridge.startupAction(senderOf(event), action));
  ipcMain.on(DESKTOP_CHANGE_SETTING_CHANNEL, (event, key) => bridge.changeSetting(senderOf(event), key));
  ipcMain.on(DESKTOP_CONNECTED_CHANNEL, event => bridge.connected(senderOf(event)));
  ipcMain.on(DESKTOP_LANGUAGE_CHANNEL, (event, language) => bridge.setLanguage(senderOf(event), language));
  ipcMain.handle(DESKTOP_MICROPHONE_CHANNEL, event => bridge.microphone(senderOf(event)));
  ipcMain.on(DESKTOP_MICROPHONE_SETTINGS_CHANNEL, event => bridge.openMicrophoneSettings(senderOf(event)));
  // Closing the last window keeps the server and the tray running.
  app.on('window-all-closed', () => undefined);
  app.on('activate', () => void bootstrap?.openWindow());
  const shutdown = new Shutdown(() => supervisor.close(), () => app.exit(0));
  app.on('will-quit', () => trayHandle?.destroy());
  app.on('before-quit', (event) => {
    quitting = true;
    desktopLog.append(`${new Date().toISOString()} Quitting\n`);
    shutdown.handleBeforeQuit(event);
  });

  const updates = new AppUpdateWorkflow({
    port: createAppUpdate({
      isPackaged: app.isPackaged,
      release: app.isPackaged && isReleaseBuild(JSON.parse(readFileSync(join(app.getAppPath(), 'package.json'), 'utf8'))),
      platform,
      appImage: process.env.APPIMAGE,
      windowsStore: process.windowsStore,
      createUpdater: () => electronUpdater.autoUpdater as unknown as IAutoUpdater,
      store: {
        currentVersion: app.getVersion(),
        fetch: (url, init) => net.fetch(url, init),
        deadline: ms => AbortSignal.timeout(ms),
        openExternal: url => shell.openExternal(url),
      },
      log,
    }),
    timers,
    log,
    runningTurns: () => supervisor.runningTurns,
    confirmRestart: async (version, runningTurns) => {
      const { t } = translator;
      const { response } = await showMessageBox(mainWindow, {
        type: 'question',
        message: t('dialogs.restartToUpdate', { version }),
        detail: t('dialogs.restartToUpdateDetail', { count: runningTurns }),
        buttons: [t('dialogs.restartNow'), t('dialogs.later')],
        defaultId: 0,
        cancelId: 1,
      });
      return response === 0;
    },
    prepareInstall: async () => {
      // On Linux the new AppImage opens while this one is still quitting, so it must find the lock free.
      app.releaseSingleInstanceLock();
      await supervisor.close();
    },
    recoverFromFailedInstall: () => {
      app.relaunch();
      app.exit(0);
    },
    openReleasePage: () => openInSystemBrowser(RELEASES_URL),
    mustMoveToApplications: () => platform === 'darwin' && !app.isInApplicationsFolder(),
    moveToApplications: () => app.moveToApplicationsFolder(),
  });

  void app.whenReady().then(async () => {
    protocol.handle(RENDERER_SCHEME, async (request) => {
      const file = resolveRendererFile(request.url, join(import.meta.dirname, 'renderer'), isFile);
      if (file.kind !== 'file') {
        return new Response('Not found', { status: 404 });
      }
      const answer = await net.fetch(pathToFileURL(file.path).href);
      const headers = new Headers(answer.headers);
      headers.set('Content-Security-Policy', rendererContentSecurityPolicy(false, ports.current));
      return new Response(answer.body, { status: answer.status, headers });
    });
    const permissions = new PermissionPolicy(rendererOrigins, microphone, log);
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
      void permissions.decide({
        permission,
        requestingUrl: details.requestingUrl,
        mediaTypes: (details as { mediaTypes?: string[] }).mediaTypes,
      }).then(callback);
    });
    session.defaultSession.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
      return permissions.allowsCheck({ permission, requestingUrl: requestingOrigin, mediaType: (details as { mediaType?: string }).mediaType });
    });
    const applyAppMenu = () => Menu.setApplicationMenu(Menu.buildFromTemplate(buildAppMenu({
      platform,
      development: !app.isPackaged,
      toggleReactGrab: () => mainWindow.send(DESKTOP_TOGGLE_REACT_GRAB_CHANNEL, null),
      translate: translator.t,
    }) as Electron.MenuItemConstructorOptions[]));
    applyAppMenu();
    const tray = createAppTray(preferences.get().startAtLogin, loginItem.available, (enabled) => {
      preferences.update({ startAtLogin: enabled });
      loginItem.apply(enabled);
      tray.setStartAtLoginAvailable(loginItem.available);
    });
    translator.onChange(() => {
      applyAppMenu();
      tray.refresh();
    });
    updates.subscribe((state) => {
      bridge.setUpdate(state.kind === 'ready' ? { kind: 'ready', version: state.version, action: state.action } : { kind: 'none' });
      tray.setUpdateOffer(state.kind === 'ready' ? { action: state.action, version: state.version, click: () => void updates.install() } : undefined);
    });
    updates.start();
    powerMonitor.on('resume', () => void updates.check());
    await bootstrap!.run();
  }).catch(error => reporter.report(error));
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

// The Electron tray vanishes from the menu bar once it is garbage collected, so the app keeps it for its whole life.
let trayHandle: Tray | undefined;

function createAppTray(startAtLogin: boolean, startAtLoginAvailable: boolean, setStartAtLogin: (enabled: boolean) => void): TrayController {
  const icon = nativeImage.createFromPath(join(import.meta.dirname, 'assets', trayIconFile(platform)));
  const tray = new Tray(icon);
  trayHandle = tray;
  return createTray({
    setToolTip: text => tray.setToolTip(text),
    setMenu: items => tray.setContextMenu(Menu.buildFromTemplate(items)),
    onClick: listener => tray.on('click', listener),
  }, {
    open: () => void bootstrap?.openWindow(),
    openOnAnotherDevice: () => void bootstrap?.openShare(),
    openProjectsFolder: () => bootstrap?.openProjectsFolder(),
    changeProjectsFolder: () => void bootstrap?.changeProjectsFolder(),
    setStartAtLogin,
    quit: () => app.quit(),
  }, { startAtLogin, startAtLoginAvailable, version: app.getVersion() }, translator.t);
}

/** The main window with its Electron window, which the dialogs take as their parent. */
type BrowserAppWindow = IAppWindow & { readonly browserWindow: BrowserWindow };

function createMainBrowserWindow(): BrowserAppWindow {
  const options = mainWindowOptions(join(import.meta.dirname, 'windows', 'main', 'preload.cjs'), nativeTheme.shouldUseDarkColors);
  const window = new BrowserWindow({ ...options, webPreferences: { ...options.webPreferences } });
  return {
    browserWindow: window,
    contents: window.webContents,
    contentsId: window.webContents.id,
    setTitle: title => window.setTitle(title),
    setRepresentedFilename: path => window.setRepresentedFilename(path),
    loadURL: url => window.loadURL(url),
    show: () => window.show(),
    focus: () => window.focus(),
    restore: () => window.restore(),
    isMinimized: () => window.isMinimized(),
    isFocused: () => window.isFocused(),
    url: () => window.webContents.getURL(),
    send: (channel, payload) => window.webContents.send(channel, payload),
    onClose: listener => window.on('close', listener),
    onClosed: listener => window.on('closed', listener),
  };
}

// Every dialog opens over the main window and modal to it; the window comes in front first, so the dialog is seen.
function showMessageBox(mainWindow: MainWindow<BrowserAppWindow>, options: Electron.MessageBoxOptions): Promise<Electron.MessageBoxReturnValue> {
  return dialog.showMessageBox(mainWindow.dialogOwner().browserWindow, options);
}

function showOpenDialog(mainWindow: MainWindow<BrowserAppWindow>, options: Electron.OpenDialogOptions): Promise<Electron.OpenDialogReturnValue> {
  return dialog.showOpenDialog(mainWindow.dialogOwner().browserWindow, options);
}

function createDialogs(mainWindow: MainWindow<BrowserAppWindow>): IDesktopDialogs {
  return {
    pickDirectory: async (defaultPath) => {
      const { canceled, filePaths } = await showOpenDialog(mainWindow, { defaultPath, properties: ['openDirectory', 'createDirectory'] });
      return canceled ? undefined : filePaths[0];
    },
    confirmWarning: async (warning) => {
      const { t } = translator;
      const { response } = await showMessageBox(mainWindow, { type: 'warning', message: folderWarningText(warning, t), buttons: [t('dialogs.useFolderAnyway'), t('dialogs.chooseAnotherFolder')], defaultId: 1, cancelId: 1 });
      return response === 0;
    },
    showProblem: async (problem) => {
      await showMessageBox(mainWindow, { type: 'error', message: folderProblemText(problem, translator.t) });
    },
    announceFolderChange: async (oldFolder) => {
      const { t } = translator;
      const { response } = await showMessageBox(mainWindow, {
        type: 'info',
        message: t('dialogs.folderChanged'),
        detail: t('dialogs.folderChangedDetail', { folder: oldFolder }),
        buttons: [t('dialogs.ok'), t('dialogs.openOldFolder')],
        defaultId: 0,
      });
      return response === 1;
    },
  };
}
