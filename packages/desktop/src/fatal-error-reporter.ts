export interface IFatalErrorHost {
  log(text: string): void;
  showErrorBox(title: string, content: string): void;
  exit(code: number): void;
}

/** A failure the main process cannot recover from: it is logged, shown once in a dialog, and the app ends. */
export class FatalErrorReporter {
  private reported = false;

  constructor(private readonly host: IFatalErrorHost) {}

  report(error: unknown): void {
    if (this.reported) {
      return;
    }
    this.reported = true;
    const detail = error instanceof Error ? error.stack ?? error.message : String(error);
    this.host.log(`fatal_error: ${detail}`);
    this.host.showErrorBox('ARC stopped', `ARC ran into a problem and has to close.\n\n${error instanceof Error ? error.message : String(error)}`);
    this.host.exit(1);
  }
}
