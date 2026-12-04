/** What the server knows about running a project; `null` while the project does not say. */
export type ProjectSettings = {
  /** Run in the project folder, and in a task folder, to make it ready to work in (installing dependencies). */
  readonly setupCommand: string | null;
  /** Starts the dev server of the preview; `{port}` stands for the port the preview picks. */
  readonly devCommand: string | null;
  /** Builds the project for the bundled preview. */
  readonly buildCommand: string | null;
  /** The folder the build writes the files the bundled preview serves, relative to the project folder. */
  readonly outputDir: string | null;
  /** The subfolder of the project where the commands run, relative to the project folder; `null` for the root. */
  readonly workingDir: string | null;
  /** Who recorded the commands (`template`, `user`, or an agent role name). */
  readonly recordedBy: string | null;
  /** The loopback port last used for the project folder's dev preview, reused across restarts when free. */
  readonly previewPort: number | null;
};

export const EMPTY_PROJECT_SETTINGS: ProjectSettings = {
  setupCommand: null,
  devCommand: null,
  buildCommand: null,
  outputDir: null,
  workingDir: null,
  recordedBy: null,
  previewPort: null,
};
