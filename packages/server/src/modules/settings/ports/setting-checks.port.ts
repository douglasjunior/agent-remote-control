export const ISettingChecksPort = Symbol('ISettingChecksPort');

/** Checks on the machine that a value needs before it is saved. */
export interface ISettingChecksPort {
  /** Why the folder cannot hold the projects, or null when it can: it, or the nearest folder that exists on its way, is one to write to. */
  projectsFolderProblem(path: string): Promise<string | null>;
  /** Whether nothing listens on the port at the address the server listens on. */
  isPortFree(port: number): Promise<boolean>;
}
