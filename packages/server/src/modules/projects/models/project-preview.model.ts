/** A command that makes a folder of the project ready to run: installing its dependencies, say. */
export type PreviewSetupStep = {
  readonly name: string;
  readonly command: string;
  /** Where it runs, relative to the project folder; `null` for the project folder. */
  readonly directory: string | null;
};

/** A process of the preview: a dev server, an API, a database started in the foreground. */
export type PreviewService = {
  readonly name: string;
  /** Runs in the foreground while the preview lives. `{port}` stands for its own port, `{port:<name>}` for a dependency's. */
  readonly command: string;
  /** Where it runs, relative to the project folder; `null` for the project folder. */
  readonly directory: string | null;
  /** It shows a page: the panel offers it as a preview to open. */
  readonly web: boolean;
  /** The services that must be ready before it starts. */
  readonly dependsOn: readonly string[];
  /**
   * Runs to its end in a dev preview before every start, before the services it depends on are awaited: clears what an
   * earlier run left when it ended without its own cleanup, such as the container of a server that crashed. No port.
   */
  readonly cleanupCommand: string | null;
  /**
   * Runs to its end in a dev preview once the services it depends on are ready and before `command`, on every start:
   * migrations or seeds against a database the service depends on. `{port:<name>}` stands for a dependency's port.
   */
  readonly prepareCommand: string | null;
  /** Builds a web service for the bundled preview. */
  readonly buildCommand: string | null;
  /** Where that build writes the files the bundled preview serves, relative to `directory`. */
  readonly outputDir: string | null;
};

/** How a project runs its previews: the setup steps, in order, then the services each preview starts. */
export type ProjectPreview = {
  readonly setup: readonly PreviewSetupStep[];
  readonly services: readonly PreviewService[];
};
