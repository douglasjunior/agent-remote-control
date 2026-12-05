export const IUserPathSourcePort = Symbol('IUserPathSourcePort');

/** Where the user's current `PATH` is read from: the login shell, or the registry on Windows. */
export interface IUserPathSourcePort {
  /** Windows compares folders case-insensitively and separates them with `;`. */
  readonly windows: boolean;
  /** Null when the read fails or times out; never rejects. */
  read(): Promise<string | null>;
}
