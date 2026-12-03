/** What the server knows about running a project; `null` while the project does not say. */
export type ProjectSettings = {
  /** Run in the project folder, and in a task folder, to make it ready to work in (installing dependencies). */
  readonly setupCommand: string | null;
  /** Starts the dev server of the preview; `{port}` stands for the port the preview picks. */
  readonly devCommand: string | null;
};

export const EMPTY_PROJECT_SETTINGS: ProjectSettings = { setupCommand: null, devCommand: null };
