export type QuitEvent = { preventDefault(): void };

/**
 * `before-quit`, handled once: the quit waits while the server shuts down (the supervisor's deadline bounds the wait),
 * then the app exits. A second `before-quit` during the wait, such as the dock's Quit pressed again, only waits too.
 */
export class Shutdown {
  private started = false;

  constructor(
    private readonly stopServer: () => Promise<void>,
    private readonly exit: () => void,
  ) {}

  handleBeforeQuit(event: QuitEvent): void {
    event.preventDefault();
    if (this.started) {
      return;
    }
    this.started = true;
    void this.stopServer().catch(() => undefined).then(() => this.exit());
  }
}
