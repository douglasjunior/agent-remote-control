export interface IPreviewProcess {
  /** Text the process writes, stdout and stderr alike, in the chunks it arrives in. */
  onOutput(listener: (text: string) => void): void;
  /** Called once, when the process ends for any reason; `code` is `null` when a signal ended it. */
  onExit(listener: (code: number | null) => void): void;
  /** Ends the process and everything it started, and resolves once it is gone. */
  stop(): Promise<void>;
}

export type PreviewProcessOptions = {
  /** The project or task folder of the preview, named in `ARC_PREVIEW_NAME`. */
  readonly folder: string;
  readonly directory: string;
  /** A shell command line, run in `directory` with the host in `HOST`. */
  readonly command: string;
  /** The port the process listens on, given in `PORT`; `null` for one that takes none (a setup step, a build). */
  readonly port: number | null;
  /** The ports of other services, given as `ARC_PORT_<NAME>` (the name in upper case, dashes as underscores). */
  readonly servicePorts?: Readonly<Record<string, number>>;
  /** The service's variables with a value, set under ARC's own. */
  readonly variables: Readonly<Record<string, string>>;
};

export interface IPreviewProcessPort {
  start(options: PreviewProcessOptions): IPreviewProcess;
}

export const IPreviewProcessPort = Symbol('IPreviewProcessPort');
