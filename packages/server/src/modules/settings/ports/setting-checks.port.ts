export const ISettingChecksPort = Symbol('ISettingChecksPort');

/** Checks on the machine that a value needs before it is saved. */
export interface ISettingChecksPort {
  /** Creates the folder when missing; answers why it cannot hold the projects, or null when it can. */
  projectsFolderProblem(path: string): Promise<string | null>;
  /** Whether nothing listens on the port of every interface. */
  isPortFree(port: number): Promise<boolean>;
}
