import type { DesktopBridge } from './desktop-bridge.js';
import { Notifications } from './notifications.js';
import { Preferences } from './preferences.js';
import { ProjectsFolder } from './projects-folder.js';
import { PortPicker } from './server/port-picker.js';
import { ServerSupervisor, SupervisorEvent } from './server/server-supervisor.js';
import { MainWindow } from './windows/main-window.js';
import { SplashWindow } from './windows/splash-window.js';


export interface IDesktopDialogs {
  pickDirectory(defaultPath: string): Promise<string | undefined>;
  /** Whether the person uses the folder anyway. */
  confirmWarning(warning: string): Promise<boolean>;
  showProblem(problem: string): Promise<void>;
  /** Says the old projects stay where they are; true when the person asks to open the old folder. */
  announceFolderChange(oldFolder: string): Promise<boolean>;
}

export type BootstrapDependencies = {
  preferences: Preferences;
  folders: ProjectsFolder;
  ports: Pick<PortPicker, 'pick'>;
  supervisor: Pick<ServerSupervisor, 'start' | 'retry' | 'restart' | 'subscribe'>;
  splash: Pick<SplashWindow, 'ask' | 'show' | 'hide'>;
  mainWindow: Pick<MainWindow, 'show'>;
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
};

/** The order of the startup, and what the app does when the server speaks or the tray asks. */
export class Bootstrap {
  private serving = false;
  private windowShown = false;
  /** A window asked for while the server was not running, opened at the next `ready`. */
  private pendingOpen?: { path?: string };

  constructor(private readonly deps: BootstrapDependencies) {
    deps.supervisor.subscribe(event => this.guard(() => this.handle(event)));
  }

  /** Asks for the projects folder when there is none, picks the port, and starts the server. */
  async run(): Promise<void> {
    await this.guard(async () => {
      await this.resolveProjectsFolder();
      await this.deps.ports.pick();
      await this.deps.splash.show({ kind: 'starting' });
      this.deps.log('Starting the server');
      this.deps.supervisor.start();
    });
  }

  /**
   * Shows the window of the web app, on `path` when given. While the server is not running the request waits: the
   * splash window is on screen and the window opens at the next `ready`.
   */
  async openWindow(path?: string): Promise<void> {
    await this.guard(async () => {
      if (this.serving) {
        await this.deps.mainWindow.show(path);
      } else {
        this.pendingOpen = { path: path ?? this.pendingOpen?.path };
      }
    });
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

  /** The tray's "Change…": checks the new folder, restarts the server on it and leaves the old projects where they are. */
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
      preferences.update({ projectsFolder: chosen });
      await supervisor.restart();
      if (current && await dialogs.announceFolderChange(current)) {
        this.deps.openPath(current);
      }
    });
  }

  private async resolveProjectsFolder(): Promise<void> {
    const saved = this.deps.preferences.get().projectsFolder;
    if (saved === undefined) {
      await this.askForFolder();
      return;
    }
    // The server never starts on a missing folder, and never creates an empty one in its place.
    while (!await this.deps.folders.exists(saved)) {
      const action = await this.deps.splash.ask({ kind: 'missing-folder', folder: saved });
      if (action === 'choose-folder') {
        await this.askForFolder();
        return;
      }
    }
  }

  private async askForFolder(): Promise<void> {
    const { dialogs, folders, preferences, splash } = this.deps;
    const suggested = folders.suggested();
    let message: string | undefined;
    for (;;) {
      const action = await splash.ask({ kind: 'choose-folder', suggested, message });
      message = undefined;
      const candidate = action === 'choose-folder' ? await dialogs.pickDirectory(suggested) : suggested;
      if (!candidate) {
        continue;
      }
      const check = await folders.check(candidate);
      if (check.problem) {
        message = check.problem;
      } else if (!check.warning || await dialogs.confirmWarning(check.warning)) {
        preferences.update({ projectsFolder: candidate });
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
        this.forgetAddress();
        await this.deps.splash.show({ kind: 'starting', note: 'Restarting…' });
        return;
      case 'down':
        return this.handleDown();
      case 'failed':
        this.forgetAddress();
        return this.handleFailed();
      default:
        return;
    }
  }

  /** The window is shown once, and again for a request that waited; after a restart the renderer follows the new address the bridge gives it. */
  private async handleReady(port: number, token: string): Promise<void> {
    const { bridge, mainWindow, splash } = this.deps;
    this.deps.log(`Server ready on port ${port}`);
    this.serving = true;
    bridge.setAddress({ url: `ws://127.0.0.1:${port}`, token });
    splash.hide();
    const pending = this.pendingOpen;
    this.pendingOpen = undefined;
    if (!this.windowShown || pending) {
      this.windowShown = true;
      await mainWindow.show(pending?.path);
      this.deps.log('Window loaded');
    }
  }

  /** The server crashed and restarts, possibly on another port, which the next start picks: the renderer has no address meanwhile. */
  private async handleDown(): Promise<void> {
    this.forgetAddress();
    await this.deps.ports.pick();
    await this.deps.splash.show({ kind: 'starting', note: 'ARC stopped unexpectedly. Restarting…' });
  }

  private forgetAddress(): void {
    this.serving = false;
    this.deps.bridge.setAddress(null);
  }

  private async handleFailed(): Promise<void> {
    const { openPath, logsDir, output, splash, supervisor } = this.deps;
    for (;;) {
      const action = await splash.ask({ kind: 'error', lines: output.last() });
      if (action === 'try-again') {
        await this.deps.ports.pick();
        await splash.show({ kind: 'starting' });
        supervisor.retry();
        return;
      }
      if (action === 'open-logs') {
        openPath(logsDir);
      }
    }
  }

  private async guard(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.deps.reportFatal(error);
    }
  }
}
