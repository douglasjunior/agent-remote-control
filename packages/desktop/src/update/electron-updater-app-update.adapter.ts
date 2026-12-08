import { AppUpdateEvent, IAppUpdateOperations } from './app-update.port.js';


/** electron-updater's own log: the feed it reads, the files it downloads and why a step failed. */
export interface IUpdaterLogger {
  info(message?: unknown): void;
  warn(message?: unknown): void;
  error(message?: unknown): void;
}

/** The part of electron-updater's `AppUpdater` that the adapter uses. */
export interface IAutoUpdater {
  logger: IUpdaterLogger | null;
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  allowDowngrade: boolean;
  allowPrerelease: boolean;
  on(event: 'update-available' | 'update-downloaded', listener: (info: { version: string }) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  checkForUpdates(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

/** The release feed of GitHub, through electron-updater: `zip` on macOS, NSIS on Windows and the AppImage on Linux. */
export class ElectronUpdaterAppUpdateAdapter implements IAppUpdateOperations {
  readonly delivery = 'download';
  private readonly listeners: ((event: AppUpdateEvent) => void)[] = [];

  /**
   * Nothing downloads or installs unless the app asks: the person decides when the app restarts. Only releases are
   * offered, also to an app installed from a pre-release, which electron-updater would otherwise keep on pre-releases.
   */
  constructor(private readonly updater: IAutoUpdater, log: (text: string) => void) {
    // Its default is the console, which a packaged app shows to no one.
    updater.logger = {
      info: message => log(`electron-updater: ${textOf(message)}`),
      warn: message => log(`electron-updater warning: ${textOf(message)}`),
      error: message => log(`electron-updater error: ${textOf(message)}`),
    };
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowDowngrade = false;
    updater.allowPrerelease = false;
    updater.on('update-available', info => this.emit({ kind: 'available', version: info.version }));
    updater.on('update-downloaded', info => this.emit({ kind: 'downloaded', version: info.version }));
    updater.on('error', error => this.emit({ kind: 'error', message: error.message }));
  }

  onEvent(listener: (event: AppUpdateEvent) => void): void {
    this.listeners.push(listener);
  }

  async check(): Promise<void> {
    await this.updater.checkForUpdates();
  }

  async download(): Promise<void> {
    await this.updater.downloadUpdate();
  }

  async install(): Promise<void> {
    // Not silent, and the app opens again afterwards.
    this.updater.quitAndInstall(false, true);
  }

  private emit(event: AppUpdateEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

function textOf(message: unknown): string {
  return message instanceof Error ? message.message : String(message);
}
