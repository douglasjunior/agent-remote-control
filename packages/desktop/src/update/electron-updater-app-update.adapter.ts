import { AppUpdateEvent, IAppUpdatePort } from './app-update.port.js';


/** electron-updater's own log. */
interface IUpdaterLogger {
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
  removeAllListeners(event: 'error'): unknown;
  checkForUpdates(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  quitAndInstall(isSilent?: boolean, isForceRunAfter?: boolean): void;
}

/** The release feed of GitHub, through electron-updater: `zip` on macOS, NSIS on Windows and the AppImage on Linux. */
export class ElectronUpdaterAppUpdateAdapter implements IAppUpdatePort {
  readonly delivery = 'download';
  private readonly listeners: ((event: AppUpdateEvent) => void)[] = [];

  /**
   * Nothing downloads or installs unless the app asks: the person decides when the app restarts. Only releases are
   * offered, also to an app installed from a pre-release, which electron-updater would otherwise keep on pre-releases.
   */
  constructor(private readonly updater: IAutoUpdater, log: (text: string) => void) {
    // Its default is the console, which a packaged app shows to no one. The update workflow logs every step and every
    // failed step in one line, so the desktop log gets the first line of the updater's warnings and errors, mostly what
    // no event carries (a differential download that falls back to the full file; on macOS a native error is also
    // logged as a warning before its event), and not its info lines, which repeat the steps. The updater's own `error` listener logs each `error` event with its stack: the workflow owns
    // that line, so the listener goes.
    updater.logger = {
      info: () => undefined,
      warn: message => log(`electron-updater warning: ${firstLineOf(message)}`),
      error: message => log(`electron-updater error: ${firstLineOf(message)}`),
    };
    updater.removeAllListeners('error');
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

function firstLineOf(message: unknown): string {
  return (message instanceof Error ? message.message : String(message)).split('\n', 1)[0];
}
