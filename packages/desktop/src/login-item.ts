import { join } from 'node:path';


export interface IAutostartFiles {
  /** Creates the folder of `path` when it is missing. */
  write(path: string, text: string): void;
  /** Does nothing when there is no file. */
  remove(path: string): void;
}

export type LoginItemDependencies = {
  platform: NodeJS.Platform;
  /** Only an installed app registers itself: a run from source would register the Electron binary. */
  isPackaged: boolean;
  /** `process.windowsStore`: inside an MSIX package `app.setLoginItemSettings` has no effect, so the switch is unavailable. */
  windowsStore?: boolean;
  /** macOS and Windows keep the login item in the system, through `app.setLoginItemSettings`. */
  setSystemLoginItem(enabled: boolean): void;
  /** Linux: the `autostart` folder of the XDG configuration, `~/.config/autostart`. */
  autostartFolder: string;
  files: IAutostartFiles;
  /** The program the autostart entry starts: the AppImage while there is one, the installed executable otherwise. */
  executable: string;
  /** Writes a line to the desktop log. */
  log(text: string): void;
};

const AUTOSTART_FILE = 'arc.desktop';

/** Opens ARC when the person signs in to the computer. */
export class LoginItem {
  private failed = false;

  constructor(private readonly deps: LoginItemDependencies) {}

  /** False once the system refused the login item (an app outside Applications, an ad hoc build): the switch is unavailable. */
  get available(): boolean {
    return !this.failed && !this.deps.windowsStore;
  }

  /** Makes the system match the preference, which is idempotent: the app calls it at every launch. */
  apply(enabled: boolean): void {
    if (!this.deps.isPackaged || !this.available) {
      return;
    }
    try {
      this.write(enabled);
    } catch (error) {
      this.failed = true;
      this.deps.log(`Start at login is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private write(enabled: boolean): void {
    const { platform, files } = this.deps;
    if (platform !== 'linux') {
      this.deps.setSystemLoginItem(enabled);
      return;
    }
    const path = join(this.deps.autostartFolder, AUTOSTART_FILE);
    if (enabled) {
      files.write(path, this.desktopEntry());
    } else {
      files.remove(path);
    }
  }

  private desktopEntry(): string {
    return [
      '[Desktop Entry]',
      'Type=Application',
      'Name=ARC',
      'Comment=Agent Remote Control',
      `Exec="${this.deps.executable}"`,
      'Terminal=false',
      'X-GNOME-Autostart-enabled=true',
      '',
    ].join('\n');
  }
}
