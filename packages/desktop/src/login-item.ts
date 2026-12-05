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
  /** macOS and Windows keep the login item in the system, through `app.setLoginItemSettings`. */
  setSystemLoginItem(enabled: boolean): void;
  /** Linux: the `autostart` folder of the XDG configuration, `~/.config/autostart`. */
  autostartFolder: string;
  files: IAutostartFiles;
  /** The program the autostart entry starts: the AppImage while there is one, the installed executable otherwise. */
  executable: string;
};

const AUTOSTART_FILE = 'arc.desktop';

/** Opens ARC when the person signs in to the computer. */
export class LoginItem {
  constructor(private readonly deps: LoginItemDependencies) {}

  /** Makes the system match the preference, which is idempotent: the app calls it at every launch. */
  apply(enabled: boolean): void {
    const { platform, isPackaged, files } = this.deps;
    if (!isPackaged) {
      return;
    }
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
