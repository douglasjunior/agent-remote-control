export type ProjectSetupResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly output: string };

export interface IProjectSetupPort {
  /** Runs a shell command in the folder and waits for it; a failure carries the end of its output. */
  run(directory: string, command: string): Promise<ProjectSetupResult>;
}

export const IProjectSetupPort = Symbol('IProjectSetupPort');
