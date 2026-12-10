import type { DesktopChangeableSetting, DesktopFolderProblem, DesktopFolderWarning } from '@agent-remote-control/protocol/desktop-api';

import type { DesktopBridge } from './desktop-bridge.js';
import { Notifications } from './notifications.js';
import { Preferences } from './preferences.js';
import { ProjectsFolder } from './projects-folder.js';
import { PortPicker } from './server/port-picker.js';
import { ServerSupervisor, SupervisorEvent } from './server/server-supervisor.js';
import { StartupScreen } from './startup/startup-screen.js';
import { MainWindow } from './windows/main-window.js';


export interface IDesktopDialogs {
  pickDirectory(defaultPath: string): Promise<string | undefined>;
  /** Whether the person uses the folder anyway. */
  confirmWarning(warning: DesktopFolderWarning): Promise<boolean>;
  showProblem(problem: DesktopFolderProblem): Promise<void>;
  /** Says the old projects stay where they are; true when the person asks to open the old folder. */
  announceFolderChange(oldFolder: string): Promise<boolean>;
}

export type BootstrapDependencies = {
  preferences: Preferences;
  folders: ProjectsFolder;
  ports: Pick<PortPicker, 'pick' | 'pickNew'>;
  supervisor: Pick<ServerSupervisor, 'start' | 'retry' | 'restart' | 'subscribe'>;
  startup: Pick<StartupScreen, 'ask' | 'show' | 'hide'>;
  mainWindow: Pick<MainWindow, 'show' | 'share' | 'setFolder' | 'reload'>;
  bridge: Pick<DesktopBridge, 'setAddress'>;
  dialogs: IDesktopDialogs;
  notifications: Pick<Notifications, 'notify'>;
  output: { last(): string[] };
  /** Opens a folder in the system's file manager. */
  openPath(path: string): void;
  logsDir: string;
  /** Appends a line to the desktop log, with its timestamp. */
  log(text: string): void;
  reportFatal(error: unknown): void;
  /** Whether the system opened the app at sign-in, so it starts in the tray. Read by `run`: macOS knows only once the app is ready. */
  openedAtLogin(): boolean;
};

/** The order of the startup, and what the app does when the server speaks or the tray asks. */
export class Bootstrap {
  private port?: number;
  /** Whether the server started last reported `ready`, so the port it was given was one it could listen on. */
  private listened = false;

  constructor(private readonly deps: BootstrapDependencies) {
    deps.supervisor.subscribe(event => this.guard(() => this.handle(event)));
  }

  /**
   * Picks the port, shows the window, whose screens follow the startup, asks for the projects folder when there is none,
   * and starts the server. Opened at sign-in, the app starts in the tray: the window opens only for a question or an
   * error of the startup, which the startup screen brings forward, or when the person opens it.
   */
  async run(): Promise<void> {
    await this.guard(async () => {
      this.deps.mainWindow.setFolder(this.deps.preferences.get().projectsFolder);
      await this.usePort(await this.deps.ports.pick());
      if (this.deps.openedAtLogin()) {
        this.deps.log('Opened at login, in the tray');
      } else {
        await this.deps.mainWindow.show();
        this.deps.log('Window shown');
      }
      await this.resolveProjectsFolder();
      await this.deps.startup.show({ kind: 'starting' });
      this.deps.log('Starting the server');
      this.deps.supervisor.start();
    });
  }

  /** Shows the window, on `path` of the web app when given; while the server is not running it shows the startup screen. */
  async openWindow(path?: string): Promise<void> {
    await this.guard(() => this.deps.mainWindow.show(path));
  }

  /** The tray's "Open on another device": the share dialog over the page the window shows. */
  async openShare(): Promise<void> {
    await this.guard(() => this.deps.mainWindow.share());
  }

  /** The renderer reported an authenticated connection to the server. */
  rendererConnected(): void {
    this.deps.log('Renderer connected to the server');
  }

  openProjectsFolder(): void {
    const folder = this.deps.preferences.get().projectsFolder;
    if (folder) {
      this.deps.openPath(folder);
    }
  }

  /** A setting the app manages for the server, changed from the renderer's settings through the app's own flow. */
  async changeSetting(key: DesktopChangeableSetting): Promise<void> {
    switch (key) {
      case 'WORKSPACE_DIR':
        return this.changeProjectsFolder();
    }
  }

  /**
   * The tray's "Change…" and Settings › General: checks the new folder, restarts the server on it and leaves the old
   * projects where they are.
   */
  async changeProjectsFolder(): Promise<void> {
    await this.guard(async () => {
      const { dialogs, folders, preferences, supervisor } = this.deps;
      const current = preferences.get().projectsFolder;
      const chosen = await dialogs.pickDirectory(current ?? folders.suggested());
      if (!chosen || chosen === current) {
        return;
      }
      const check = await folders.check(chosen);
      if (check.problem) {
        await dialogs.showProblem(check.problem);
        return;
      }
      if (check.warning && !await dialogs.confirmWarning(check.warning)) {
        return;
      }
      this.useProjectsFolder(chosen);
      await supervisor.restart();
      if (current && await dialogs.announceFolderChange(current)) {
        this.deps.openPath(current);
      }
    });
  }

  /**
   * The renderer's Content-Security-Policy names the server's port, so the page is served after the first pick and
   * loaded again when a later start picks another port.
   */
  private async usePort(port: number): Promise<void> {
    const changed = this.port !== undefined && this.port !== port;
    this.port = port;
    if (changed) {
      await this.deps.mainWindow.reload();
    }
  }

  /** Keeps the folder the projects live in as the one the next start passes to the server, and shows it in the title of the window. */
  private useProjectsFolder(folder: string): void {
    this.deps.preferences.update({ projectsFolder: folder });
    this.deps.mainWindow.setFolder(folder);
  }

  private async resolveProjectsFolder(): Promise<void> {
    const saved = this.deps.preferences.get().projectsFolder;
    if (saved === undefined) {
      await this.askForFolder();
      return;
    }
    // The server never starts on a missing folder, and never creates an empty one in its place.
    while (!await this.deps.folders.exists(saved)) {
      const action = await this.deps.startup.ask({ kind: 'missing-folder', folder: saved });
      if (action === 'choose-folder') {
        await this.askForFolder();
        return;
      }
      if (action === 'open-logs') {
        this.deps.openPath(this.deps.logsDir);
      }
    }
  }

  private async askForFolder(): Promise<void> {
    const { dialogs, folders, startup } = this.deps;
    const suggested = folders.suggested();
    let problem: DesktopFolderProblem | undefined;
    for (;;) {
      const action = await startup.ask({ kind: 'choose-folder', suggested, problem });
      problem = undefined;
      const candidate = action === 'choose-folder' ? await dialogs.pickDirectory(suggested) : suggested;
      if (!candidate) {
        continue;
      }
      const check = await folders.check(candidate);
      if (check.problem) {
        problem = check.problem;
      } else if (!check.warning || await dialogs.confirmWarning(check.warning)) {
        this.useProjectsFolder(candidate);
        return;
      }
    }
  }

  private async handle(event: SupervisorEvent): Promise<void> {
    switch (event.type) {
      case 'ready':
        return this.handleReady(event.port, event.token);
      case 'notify':
        this.deps.notifications.notify(event);
        return;
      case 'stopping':
        this.listened = false;
        this.deps.log('Server restarting');
        this.deps.bridge.setAddress(null);
        await this.deps.startup.show({ kind: 'starting', note: 'restarting' });
        return;
      case 'closing':
        this.deps.log('Server closing');
        this.deps.bridge.setAddress(null);
        await this.deps.startup.show({ kind: 'closing' });
        return;
      case 'down':
        return this.handleDown();
      case 'failed':
        this.deps.log('Server failed to start after repeated restarts');
        this.deps.bridge.setAddress(null);
        return this.handleFailed();
    }
  }

  /** The renderer follows each new address the bridge gives it, after a restart too. */
  private handleReady(port: number, token: string): void {
    this.listened = true;
    this.deps.log(`Server ready on port ${port}`);
    this.deps.bridge.setAddress({ url: `ws://127.0.0.1:${port}`, token });
    this.deps.startup.hide();
  }

  /** The server crashed and restarts, possibly on another port, which the next start picks: the renderer has no address meanwhile. */
  private async handleDown(): Promise<void> {
    this.deps.log('Server stopped unexpectedly');
    this.deps.bridge.setAddress(null);
    await this.pickPortAfterExit();
    await this.deps.startup.show({ kind: 'starting', note: 'stopped' });
  }

  private async handleFailed(): Promise<void> {
    const { openPath, logsDir, output, startup, supervisor } = this.deps;
    for (;;) {
      const action = await startup.ask({ kind: 'error', lines: output.last() });
      if (action === 'try-again' || action === 'choose-folder') {
        if (action === 'choose-folder') {
          await this.askForFolder();
        }
        await this.pickPortAfterExit();
        await startup.show({ kind: 'starting' });
        supervisor.retry();
        return;
      }
      if (action === 'open-logs') {
        openPath(logsDir);
      }
    }
  }

  /**
   * A server that exited before `ready` may have failed to listen on its port, taken on another address it listens on,
   * so the next start takes a new one; one that exited after `ready` keeps its port.
   */
  private async pickPortAfterExit(): Promise<void> {
    const { ports } = this.deps;
    await this.usePort(await (this.listened ? ports.pick() : ports.pickNew()));
    this.listened = false;
  }

  private async guard(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.deps.reportFatal(error);
    }
  }
}
