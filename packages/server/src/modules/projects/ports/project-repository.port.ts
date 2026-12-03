export interface IProjectRepositoryPort {
  /** Starts a git repository on `main` with every file committed once, giving it an identity of its own only when git has none. */
  initialize(directory: string): Promise<void>;
}

export const IProjectRepositoryPort = Symbol('IProjectRepositoryPort');
