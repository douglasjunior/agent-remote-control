export interface IWorkspacePort {
  getBaseDirectory(): string;
  resolveRepositoryPath(repositoryName: string): string;
  ensureDirectory(path: string): Promise<void>;
  /** Whether `path` is an existing directory, which a session needs before it loads into it. */
  directoryExists(path: string): Promise<boolean>;
  listProjectFolders(): Promise<readonly string[]>;
}

export const IWorkspacePort = Symbol('IWorkspacePort');
