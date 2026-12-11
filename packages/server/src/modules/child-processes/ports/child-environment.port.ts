import type { SettingKey } from '@agent-remote-control/protocol/settings';


export type ChildEnvironmentOptions = {
  /** Catalog settings the child needs. Each one with a value is passed under the name of its environment variable; a secret is never passed. */
  readonly settings?: readonly SettingKey[];
  /** Variables the child gets unless the server's own environment already has them. */
  readonly defaults?: NodeJS.ProcessEnv;
  /** Variables set last, so they win over the base environment and over `settings`. */
  readonly variables?: NodeJS.ProcessEnv;
  /** The child's working directory, which becomes its `PWD`. */
  readonly cwd?: string;
};

/**
 * The environment of every child process the server starts. It begins with `IUserShellPort.environment()`, the
 * server's own environment over what the user's shell exports, without the variables of the catalog (the secrets and everything else
 * the server reads for itself) and without the ones the shell or the package manager that started the server
 * exported, then adds what the child asks for.
 */
export interface IChildEnvironmentPort {
  build(options?: ChildEnvironmentOptions): NodeJS.ProcessEnv;
}

export const IChildEnvironmentPort = Symbol('IChildEnvironmentPort');
