import { IGuardedContents, NavigationGuard } from './navigation-guard.js';


/** The window shows the web app of the server, a page like any browser opens: no preload script and no access to Node.js. */
export const MAIN_WINDOW_OPTIONS = {
  title: 'ARC',
  width: 1280,
  height: 840,
  minWidth: 800,
  minHeight: 600,
  webPreferences: {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
  },
} as const;

export interface IAppWindow {
  readonly contents: IGuardedContents;
  loadURL(url: string): Promise<void>;
  show(): void;
  focus(): void;
  restore(): void;
  isMinimized(): boolean;
  isFocused(): boolean;
  /** The address the page shows now, which follows the web app's own navigation. */
  url(): string;
  onClosed(listener: () => void): void;
}

export type ServerAddress = {
  port: number;
  token: string;
};

/** The window on the server's own origin. Closing it leaves the server running; showing it again makes a new one. */
export class MainWindow {
  private window?: IAppWindow;
  private origin?: string;
  private readonly guard: NavigationGuard;

  constructor(
    private readonly createWindow: () => IAppWindow,
    openExternal: (url: string) => void,
  ) {
    this.guard = new NavigationGuard(() => this.origin, openExternal);
  }

  /** The origin of the server the window shows, once it was shown. */
  get serverOrigin(): string | undefined {
    return this.origin;
  }

  /** Shows the window on `path` of the server, signed in. */
  async show(address: ServerAddress, path = '/'): Promise<void> {
    this.origin = `http://127.0.0.1:${address.port}`;
    const window = this.window ?? this.create();
    if (window.isMinimized()) {
      window.restore();
    }
    window.show();
    window.focus();
    await window.loadURL(this.urlOf(address, path));
  }

  /** Loads the page again when the server restarted, so the window follows its new port and token. */
  async follow(address: ServerAddress): Promise<void> {
    if (this.window) {
      await this.show(address);
    }
  }

  /** Whether the window is in front of the person and shows that conversation. */
  showsConversation(conversationId: string): boolean {
    const window = this.window;
    if (!window || window.isMinimized() || !window.isFocused() || !URL.canParse(window.url())) {
      return false;
    }
    return new URL(window.url()).pathname === `/c/${encodeURIComponent(conversationId)}`;
  }

  private create(): IAppWindow {
    const window = this.createWindow();
    this.guard.attach(window.contents);
    window.onClosed(() => {
      this.window = undefined;
    });
    this.window = window;
    return window;
  }

  /** The web app stores the token it finds in the hash and clears it, so a new origin or an empty profile signs in by itself. */
  private urlOf(address: ServerAddress, path: string): string {
    return `${this.origin}${path}#token=${encodeURIComponent(address.token)}`;
  }
}
