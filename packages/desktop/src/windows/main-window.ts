import { IGuardedContents, NavigationGuard } from './navigation-guard.js';
import { originOf } from './origin.js';


/**
 * The window shows the renderer, whose preload script is the only bridge to the app: the page is isolated, sandboxed
 * and has no access to Node.js.
 */
export function mainWindowOptions(preload: string) {
  return {
    title: 'ARC',
    width: 1280,
    height: 840,
    minWidth: 800,
    minHeight: 600,
    webPreferences: {
      preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  } as const;
}

/**
 * A path of the app: it starts with one slash that no second slash or backslash follows. `//host` and `/\host` are
 * addresses of another origin once resolved against the app's URL.
 */
function isAppPath(path: string): boolean {
  return /^\/($|[^/\\])/.test(path);
}

export interface IAppWindow {
  readonly contents: IGuardedContents;
  /** The id of the web contents of the page. */
  readonly contentsId: number;
  loadURL(url: string): Promise<void>;
  show(): void;
  focus(): void;
  restore(): void;
  isMinimized(): boolean;
  isFocused(): boolean;
  /** The address the page shows now, which follows the web app's own navigation. */
  url(): string;
  /** Sends a message to the preload script of the page. */
  send(channel: string, payload: unknown): void;
  onClosed(listener: () => void): void;
}

export type MainWindowOptions = {
  /** Where the renderer is: `app://arc` once packaged, the development server's address while developing. */
  appUrl: string;
  /** The window closed, for any reason. */
  onClosed?: () => void;
  /** The channel that asks the renderer to show a path of the app. */
  navigateChannel: string;
};

/** The window of the renderer. Closing it leaves the server running; showing it again makes a new one. */
export class MainWindow {
  private window?: IAppWindow;
  private loading: Promise<void> = Promise.resolve();
  private readonly guard: NavigationGuard;

  constructor(
    private readonly createWindow: () => IAppWindow,
    openExternal: (url: string) => void,
    private readonly options: MainWindowOptions,
  ) {
    this.guard = new NavigationGuard([originOf(options.appUrl)!], openExternal);
  }

  /**
   * Shows the window, on `path` of the app when given. A new window loads the renderer on that path; one that is open
   * keeps its state and the renderer moves to the path through its router.
   */
  async show(path?: string): Promise<void> {
    const safePath = path !== undefined && isAppPath(path) ? path : undefined;
    const existing = this.window;
    const window = existing ?? this.create();
    if (window.isMinimized()) {
      window.restore();
    }
    window.show();
    window.focus();
    if (!existing) {
      this.loading = window.loadURL(new URL(safePath ?? '/', this.options.appUrl).href);
    }
    await this.loading;
    if (existing && safePath !== undefined) {
      window.send(this.options.navigateChannel, safePath);
    }
  }

  /** Whether the web contents with that id is the page of the window. */
  owns(contentsId: number): boolean {
    return this.window?.contentsId === contentsId;
  }

  /** Sends a message to the page when there is a window. */
  send(channel: string, payload: unknown): void {
    this.window?.send(channel, payload);
  }

  /** Whether the window is in front of the person and shows that conversation. */
  showsConversation(conversationId: string): boolean {
    const window = this.window;
    if (!window || window.isMinimized() || !window.isFocused() || !URL.canParse(window.url())) {
      return false;
    }
    const conversation = `/c/${encodeURIComponent(conversationId)}`;
    const { pathname } = new URL(window.url());
    return pathname === conversation || pathname.startsWith(`${conversation}/`);
  }

  private create(): IAppWindow {
    const window = this.createWindow();
    this.guard.attach(window.contents);
    window.onClosed(() => {
      this.window = undefined;
      this.options.onClosed?.();
    });
    this.window = window;
    return window;
  }
}
