import type { DesktopFolderProblem, DesktopFolderWarning } from '@agent-remote-control/protocol/desktop-api';
import { posix, win32 } from 'node:path';


export interface IFolderFileSystem {
  /** Creates the folder and its parents when missing. */
  ensure(path: string): Promise<void>;
  /** Rejects when the app cannot write in the folder. */
  assertWritable(path: string): Promise<void>;
  isDirectory(path: string): Promise<boolean>;
}

export type FolderCheck = {
  /** Why the folder cannot be used. */
  problem?: DesktopFolderProblem;
  /** What the person should know before using the folder anyway. */
  warning?: DesktopFolderWarning;
};

export type ProjectsFolderContext = {
  platform: NodeJS.Platform;
  home: string;
  /** The folders of the app itself (resources, user data), where projects must not live. */
  appFolders: readonly string[];
  fileSystem: IFolderFileSystem;
};

const SYSTEM_FOLDERS = {
  posix: ['/Applications', '/System', '/Library', '/usr', '/bin', '/sbin', '/etc'],
  win32: ['C:\\Windows', 'C:\\Program Files', 'C:\\Program Files (x86)', 'C:\\ProgramData'],
};

const CLOUD_FOLDER_PATTERNS = [/\/Mobile Documents\//i, /\/iCloud Drive\//i, /\/OneDrive[^/]*\//i, /\/Dropbox\//i, /\/Google Drive\//i, /\/GoogleDrive\//i];

const WINDOWS_PATH_WARNING_LENGTH = 60;

/** Where the projects live: the folder suggested on the first launch, what makes a folder unfit and whether it is still there. */
export class ProjectsFolder {
  private readonly path: typeof posix;

  constructor(private readonly context: ProjectsFolderContext) {
    this.path = context.platform === 'win32' ? win32 : posix;
  }

  suggested(): string {
    return this.path.join(this.context.home, 'ARC Projects');
  }

  async exists(folder: string): Promise<boolean> {
    return this.context.fileSystem.isDirectory(folder);
  }

  async check(folder: string): Promise<FolderCheck> {
    if (!this.path.isAbsolute(folder)) {
      return { problem: 'notAbsolute' };
    }
    const resolved = this.path.resolve(folder);
    if (this.isRoot(resolved) || this.isSystemFolder(resolved)) {
      return { problem: 'systemFolder' };
    }
    if (this.context.appFolders.some(appFolder => this.isInside(appFolder, resolved))) {
      return { problem: 'insideApp' };
    }
    try {
      await this.context.fileSystem.ensure(resolved);
      await this.context.fileSystem.assertWritable(resolved);
    } catch {
      return { problem: 'notWritable' };
    }
    return this.warningFor(resolved);
  }

  private warningFor(folder: string): FolderCheck {
    const normalized = `${folder.replaceAll('\\', '/')}/`;
    if (CLOUD_FOLDER_PATTERNS.some(pattern => pattern.test(normalized))) {
      return { warning: 'cloudSynced' };
    }
    if (this.context.platform === 'win32' && folder.length > WINDOWS_PATH_WARNING_LENGTH) {
      return { warning: 'longPath' };
    }
    return {};
  }

  private isRoot(folder: string): boolean {
    return this.path.parse(folder).root === folder;
  }

  private isSystemFolder(folder: string): boolean {
    const folders = this.context.platform === 'win32' ? SYSTEM_FOLDERS.win32 : SYSTEM_FOLDERS.posix;
    return folders.some(systemFolder => this.isInside(systemFolder, folder));
  }

  private isInside(parent: string, child: string): boolean {
    const fold = (value: string) => (this.context.platform === 'win32' ? value.toLowerCase() : value);
    const relative = this.path.relative(fold(this.path.resolve(parent)), fold(child));
    return relative === '' || (!relative.startsWith('..') && !this.path.isAbsolute(relative));
  }
}
