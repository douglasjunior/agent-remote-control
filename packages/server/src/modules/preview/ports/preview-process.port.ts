export interface IPreviewProcess {
  /** Text the process writes, stdout and stderr alike, in the chunks it arrives in. */
  onOutput(listener: (text: string) => void): void;
  /** Called once, when the process ends for any reason; `code` is `null` when a signal ended it. */
  onExit(listener: (code: number | null) => void): void;
  /** Ends the process and everything it started, and resolves once it is gone. */
  stop(): Promise<void>;
}

export type PreviewProcessOptions = {
  readonly directory: string;
  /** A shell command line, run in `directory` with the port in `PORT` and the host in `HOST`. */
  readonly command: string;
  readonly port: number;
};

export interface IPreviewProcessPort {
  start(options: PreviewProcessOptions): IPreviewProcess;
}

export const IPreviewProcessPort = Symbol('IPreviewProcessPort');
