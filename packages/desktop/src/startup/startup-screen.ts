import { DESKTOP_STARTUP_ACTIONS, type DesktopStartupAction, type DesktopStartupState } from '@agent-remote-control/protocol/desktop-api';


export type StartupScreenDependencies = {
  /** Tells the renderer which screen to show. */
  publish(state: DesktopStartupState): void;
  /** Brings the main window to the front, which holds the screen. */
  showWindow(): Promise<void>;
  quit(): void;
};

/** The state a question needs the person's eyes on, so the window comes forward for it. */
const NEEDS_ATTENTION = new Set<DesktopStartupState['kind']>(['choose-folder', 'missing-folder', 'error']);

type Answer = Exclude<DesktopStartupAction, 'quit'>;

/**
 * The screens that cover the web app while the server does not serve it: the question about the projects folder, a
 * missing folder, the wait for the server, its errors and the close. The renderer draws them; this keeps the answer the person gives.
 */
export class StartupScreen {
  private pending?: (action: Answer) => void;

  constructor(private readonly deps: StartupScreenDependencies) {}

  async show(state: DesktopStartupState): Promise<void> {
    this.deps.publish(state);
    if (NEEDS_ATTENTION.has(state.kind)) {
      await this.deps.showWindow();
    }
  }

  /** Shows the state and resolves with the button the person presses. */
  async ask(state: DesktopStartupState): Promise<Answer> {
    const answer = new Promise<Answer>((resolve) => {
      this.pending = resolve;
    });
    await this.show(state);
    return answer;
  }

  /** What the renderer reports; anything but a known action is dropped. */
  handleAction(raw: unknown): void {
    const action = DESKTOP_STARTUP_ACTIONS.find(known => known === raw);
    if (action === 'quit') {
      this.deps.quit();
    } else if (action && this.pending) {
      const resolve = this.pending;
      this.pending = undefined;
      resolve(action);
    }
  }

  /** The server runs: the renderer moves on to the app. */
  hide(): void {
    this.pending = undefined;
    this.deps.publish({ kind: 'ready' });
  }
}
