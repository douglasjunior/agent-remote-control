import { z } from 'zod';


export const SPLASH_STATE_CHANNEL = 'splash:state';
export const SPLASH_ACTION_CHANNEL = 'splash:action';

export type SplashState =
  | { kind: 'choose-folder'; suggested: string; message?: string }
  | { kind: 'missing-folder'; folder: string }
  | { kind: 'starting'; note?: string }
  | { kind: 'error'; lines: string[] };

const splashActionSchema = z.enum(['use-suggested', 'choose-folder', 'try-again', 'open-logs']);
export type SplashAction = z.infer<typeof splashActionSchema>;

export function splashWindowOptions(preload: string) {
  return {
    title: 'ARC',
    width: 520,
    height: 440,
    resizable: false,
    minimizable: false,
    maximizable: false,
    webPreferences: {
      preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  } as const;
}

export interface ISplashBrowserWindow {
  /** Resolves when the page has loaded. */
  loadFile(path: string): Promise<void>;
  send(channel: string, state: SplashState): void;
  show(): void;
  close(): void;
  onClosed(listener: () => void): void;
}

/**
 * The small window of the steps before the web app: the question about the projects folder, a missing folder, the wait
 * for the server and its errors. Its page is static and only reports which button was pressed.
 */
export class SplashWindow {
  private window?: ISplashBrowserWindow;
  private page?: Promise<void>;
  private pending?: (action: SplashAction) => void;

  constructor(
    private readonly createWindow: () => ISplashBrowserWindow,
    private readonly pagePath: string,
    /** Called when the person closes the window while a question waits, so the app does not wait for ever. */
    private readonly onAbandoned: () => void,
  ) {}

  async show(state: SplashState): Promise<void> {
    const window = this.window ?? this.open();
    await this.page;
    if (this.window === window) {
      window.show();
      window.send(SPLASH_STATE_CHANNEL, state);
    }
  }

  /** Shows the state and resolves with the button the person presses. */
  async ask(state: SplashState): Promise<SplashAction> {
    const answer = new Promise<SplashAction>((resolve) => {
      this.pending = resolve;
    });
    await this.show(state);
    return answer;
  }

  /** What the page reports; anything else is dropped. */
  handleAction(raw: unknown): void {
    const action = splashActionSchema.safeParse(raw);
    if (action.success && this.pending) {
      const resolve = this.pending;
      this.pending = undefined;
      resolve(action.data);
    }
  }

  hide(): void {
    const window = this.window;
    this.window = undefined;
    this.pending = undefined;
    window?.close();
  }

  private open(): ISplashBrowserWindow {
    const window = this.createWindow();
    this.window = window;
    window.onClosed(() => {
      if (this.window !== window) {
        return;
      }
      this.window = undefined;
      if (this.pending) {
        this.pending = undefined;
        this.onAbandoned();
      }
    });
    this.page = window.loadFile(this.pagePath);
    return window;
  }
}
