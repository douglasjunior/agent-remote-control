import { posix, win32 } from 'node:path';


export interface IFolderFileSystem {
  /** Creates the folder and its parents when missing. */
  ensure(path: string): Promise<void>;
  /** Rejects when the app cannot write in the folder. */
  assertWritable(path: string): Promise<void>;
  isDirectory(path: string): Promise<boolean>;
}

export type FolderCheck = {
  /** Why the folder cannot be used, in plain words. */
  problem?: string;
  /** What the person should know before using the folder anyway. */
  warning?: string;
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
      return { problem: 'Choose a folder by its full path.' };
    }
    const resolved = this.path.resolve(folder);
    if (this.isRoot(resolved) || this.isSystemFolder(resolved)) {
      return { problem: 'This is a system folder. Choose a folder of your own, such as one inside your home folder.' };
    }
    if (this.context.appFolders.some(appFolder => this.isInside(appFolder, resolved))) {
      return { problem: 'This folder belongs to ARC itself and can be replaced when ARC updates. Choose another one.' };
    }
    try {
      await this.context.fileSystem.ensure(resolved);
      await this.context.fileSystem.assertWritable(resolved);
    } catch {
      return { problem: 'ARC cannot write in this folder. Choose another one.' };
    }
    return this.warningFor(resolved);
  }

  private warningFor(folder: string): FolderCheck {
    const normalized = `${folder.replaceAll('\\', '/')}/`;
    if (CLOUD_FOLDER_PATTERNS.some(pattern => pattern.test(normalized))) {
      return { warning: 'This folder looks synced to the cloud. Syncing node_modules and git worktrees is slow and can corrupt them.' };
    }
    if (this.context.platform === 'win32' && folder.length > WINDOWS_PATH_WARNING_LENGTH) {
      return { warning: 'This path is long, and task folders nest deep under it. Windows may refuse some of them.' };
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
