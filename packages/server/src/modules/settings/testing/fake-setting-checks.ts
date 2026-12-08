import type { FolderProblem, ISettingChecksPort } from '../ports/setting-checks.port.js';


export class FakeSettingChecks implements ISettingChecksPort {
  /** The ports another program holds. */
  readonly busyPorts = new Set<number>();
  /** The problem of each folder; any other folder can hold the projects. */
  readonly folderProblems = new Map<string, FolderProblem>();

  projectsFolderProblem(path: string): Promise<FolderProblem | null> {
    return Promise.resolve(this.folderProblems.get(path) ?? null);
  }

  isPortFree(port: number): Promise<boolean> {
    return Promise.resolve(!this.busyPorts.has(port));
  }
}
