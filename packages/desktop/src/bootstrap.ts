import { Notifications } from './notifications.js';
import { Preferences } from './preferences.js';
import { ProjectsFolder } from './projects-folder.js';
import { PortPicker } from './server/port-picker.js';
import { ITimers, ServerSupervisor, SupervisorEvent } from './server/server-supervisor.js';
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
  ports: PortPicker;
  supervisor: Pick<ServerSupervisor, 'start' | 'retry' | 'restart' | 'send' | 'subscribe'>;
  splash: Pick<SplashWindow, 'ask' | 'show' | 'hide'>;
  mainWindow: Pick<MainWindow, 'show' | 'follow' | 'forget'>;
  dialogs: IDesktopDialogs;
  notifications: Pick<Notifications, 'notify'>;
  output: { last(): string[] };
  /** Opens a folder in the system's file manager. */
  openPath(path: string): void;
  logsDir: string;
  reportFatal(error: unknown): void;
  timers: ITimers;
  /** How long the server has to restart on a port the app sent before the app restarts it. */
  settingWatchdogMs?: number;
};

const DEFAULT_SETTING_WATCHDOG_MS = 20_000;

/** The order of the startup, and what the app does when the server speaks or the tray asks. */
export class Bootstrap {
  private address?: { port: number; token: string };
  private windowShown = false;
  private watchdog?: unknown;

  constructor(private readonly deps: BootstrapDependencies) {
    deps.supervisor.subscribe(event => this.guard(() => this.handle(event)));
  }

  /** Asks for the projects folder when there is none, picks the port, and starts the server. */
  async run(): Promise<void> {
    await this.guard(async () => {
      await this.resolveProjectsFolder();
      await this.resolvePort();
      await this.deps.splash.show({ kind: 'starting' });
      this.deps.supervisor.start();
    });
  }

  /** Shows the window of the web app, on `path` when given. */
  async openWindow(path?: string): Promise<void> {
    await this.guard(async () => {
      if (this.address) {
        await this.deps.mainWindow.show(this.address, path);
      }
    });
  }

  /** Drops the timer that would restart the server, as the app quits. */
  close(): void {
    this.clearWatchdog();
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

  private async resolvePort(): Promise<void> {
    if (this.deps.preferences.get().port === undefined) {
      this.deps.preferences.update({ port: await this.deps.ports.first() });
    }
  }

  private async handle(event: SupervisorEvent): Promise<void> {
    switch (event.type) {
      case 'ready':
        return this.handleReady(event.port, event.token);
      case 'portInUse':
        return this.handlePortInUse(event.port);
      case 'notify':
        this.deps.notifications.notify(event);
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

  private async handleReady(port: number, token: string): Promise<void> {
    const { mainWindow, preferences, splash } = this.deps;
    this.clearWatchdog();
    if (preferences.get().port !== port) {
      preferences.update({ port });
    }
    this.address = { port, token };
    splash.hide();
    if (this.windowShown) {
      await mainWindow.follow(this.address);
      return;
    }
    this.windowShown = true;
    await mainWindow.show(this.address);
  }

  /** Another program holds the port: a free one is saved as a setting, and saving it restarts the server on it. */
  private async handlePortInUse(busy: number): Promise<void> {
    const port = await this.deps.ports.after(busy);
    this.deps.preferences.update({ port });
    await this.deps.splash.show({ kind: 'starting', note: `Another program uses port ${busy}. ARC is switching to port ${port}.` });
    this.deps.supervisor.send({ type: 'setting', key: 'PORT', value: port });
    // A server that refuses the setting says nothing more and the splash window would wait for good.
    this.clearWatchdog();
    this.watchdog = this.deps.timers.set(() => {
      this.watchdog = undefined;
      void this.guard(() => this.deps.supervisor.restart());
    }, this.deps.settingWatchdogMs ?? DEFAULT_SETTING_WATCHDOG_MS);
  }

  /** The server crashed and restarts: the port it held may now belong to another program, so the window has no address to open. */
  private async handleDown(): Promise<void> {
    this.forgetAddress();
    await this.deps.splash.show({ kind: 'starting', note: 'ARC stopped unexpectedly. Restarting…' });
  }

  private forgetAddress(): void {
    this.address = undefined;
    this.deps.mainWindow.forget();
    this.clearWatchdog();
  }

  private clearWatchdog(): void {
    if (this.watchdog !== undefined) {
      this.deps.timers.clear(this.watchdog);
      this.watchdog = undefined;
    }
  }

  private async handleFailed(): Promise<void> {
    const { openPath, logsDir, output, splash, supervisor } = this.deps;
    for (;;) {
      const action = await splash.ask({ kind: 'error', lines: output.last() });
      if (action === 'try-again') {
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
