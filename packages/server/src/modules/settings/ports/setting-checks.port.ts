import type { MessageCode } from '@agent-remote-control/protocol/server-message';


export const ISettingChecksPort = Symbol('ISettingChecksPort');

export type FolderProblem = Extract<MessageCode, `settings.folder.${string}`>;

/** Checks on the machine that a value needs before it is saved. */
export interface ISettingChecksPort {
  /** The code of why the folder cannot hold the projects, or null when it can: it, or the nearest folder that exists on its way, is one to write to. */
  projectsFolderProblem(path: string): Promise<FolderProblem | null>;
  /** Whether nothing listens on the port at the address the server listens on. */
  isPortFree(port: number): Promise<boolean>;
}
