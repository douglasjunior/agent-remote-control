import { IGuardedContents, NavigationGuard } from './navigation-guard.js';
import { originOf } from './origin.js';
import { windowTitle } from './window-title.js';


/** The app's `--background` in each theme, so the window shows no other color before the page paints. */
const LIGHT_BACKGROUND = '#ffffff';
const DARK_BACKGROUND = '#0c0e0f';

/**
 * The window shows the renderer, whose preload script is the only bridge to the app: the page is isolated, sandboxed
 * and has no access to Node.js.
 */
export function mainWindowOptions(preload: string, dark: boolean) {
  return {
    backgroundColor: dark ? DARK_BACKGROUND : LIGHT_BACKGROUND,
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
 * A path of the app: it starts with one slash that no second slash or backslash follows, has no control characters (which URL parsing strips, so `/\t/host` would become `//host`) and
 * resolves against the app's URL to the app's own origin.
 */
function isAppPath(path: string, appUrl: string): boolean {
  // eslint-disable-next-line no-control-regex
  if (!/^\/($|[^/\\])/.test(path) || /[\u0000-\u001f\u007f]/.test(path)) {
    return false;
  }
  return originOf(new URL(path, appUrl).href) === originOf(appUrl);
}

export interface IAppWindow {
  readonly contents: IGuardedContents;
  /** The id of the web contents of the page. */
  readonly contentsId: number;
  setTitle(title: string): void;
  /** The file the title bar stands for; macOS shows it as the proxy icon of the title. */
  setRepresentedFilename(path: string): void;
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
  /** The window is about to close; its page is still there. */
  onClose(listener: () => void): void;
  onClosed(listener: () => void): void;
}

export type MainWindowOptions = {
  /** Where the renderer is: `app://arc` once packaged, the development server's address while developing. */
  appUrl: string;
  /** The window closed, for any reason. */
  onClosed?: () => void;
  /** The current page of the window failed to load; the window stays, blank. A load that a newer one replaced is not a failure. */
  onLoadFailed: (error: unknown) => void;
  /** The channel that asks the renderer to show a path of the app. */
  navigateChannel: string;
  /** How the window shows the share dialog: the channel that asks the open page, and the path a new window loads. */
  share: { channel: string; path: string };
  home: string;
  platform: string;
};

/**
 * The window of the renderer. Closing it leaves the server running; showing it again makes a new one, on the page the
 * closed one showed.
 */
export class MainWindow<W extends IAppWindow = IAppWindow> {
  private window?: W;
  private lastPath?: string;
  private loading: Promise<void> = Promise.resolve();
  private folder?: string;
  private pageTitle = 'ARC';
  private readonly guard: NavigationGuard;

  constructor(
    private readonly createWindow: () => W,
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
    const safePath = path !== undefined && isAppPath(path, this.options.appUrl) ? path : undefined;
    const existing = this.window;
    const window = this.reveal(safePath);
    await this.loaded();
    if (existing && safePath !== undefined) {
      window.send(this.options.navigateChannel, safePath);
    }
  }

  /**
   * The window the app's dialogs open over, modal to it: shown, restored and in front, so the dialog is seen. A native
   * dialog needs the window and not its page, so it waits for no load.
   */
  dialogOwner(): W {
    return this.reveal();
  }

  /** Brings the window in front, making one on `path` (else the last page) when there is none. */
  private reveal(path?: string): W {
    const existing = this.window;
    const window = existing ?? this.create();
    if (window.isMinimized()) {
      window.restore();
    }
    window.show();
    window.focus();
    if (!existing) {
      this.load(window, new URL(path ?? this.lastPath ?? '/', this.options.appUrl).href);
    }
    return window;
  }

  /** Shows the window with the share dialog over the page it shows; a new window opens the dialog over the home page. */
  async share(): Promise<void> {
    const existing = this.window;
    await this.show(existing ? undefined : this.options.share.path);
    existing?.send(this.options.share.channel, null);
  }

  /** Loads the page of the open window again, so the policy it was served under follows the server's port. */
  async reload(): Promise<void> {
    const window = this.window;
    if (window) {
      this.load(window, window.url());
      await this.loaded();
    }
  }

  /** The projects folder the title shows; the open window follows. */
  setFolder(folder: string | undefined): void {
    this.folder = folder;
    if (this.window) {
      this.retitle(this.window);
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

  private retitle(window: IAppWindow): void {
    const { home, platform } = this.options;
    window.setTitle(windowTitle(this.pageTitle, this.folder, home, platform));
    if (this.folder && platform === 'darwin') {
      window.setRepresentedFilename(this.folder);
    }
  }

  /** The path, query and hash of an address of the app; undefined for any other address. */
  private pageOf(url: string): string | undefined {
    if (!URL.canParse(url) || originOf(url) !== originOf(this.options.appUrl)) {
      return undefined;
    }
    const { pathname, search, hash } = new URL(url);
    const page = pathname + search + hash;
    return isAppPath(page, this.options.appUrl) ? page : undefined;
  }

  /**
   * Reports a failed load once, where it happens, whether or not anything waits for the page. A load that a newer one
   * replaced, or whose window closed, rejects with `ERR_ABORTED` and is not reported.
   */
  private load(window: W, url: string): void {
    const loading: Promise<void> = window.loadURL(url).catch((error: unknown) => {
      if (this.window === window && this.loading === loading) {
        this.options.onLoadFailed(error);
      }
    });
    this.loading = loading;
  }

  /** Waits for the window's latest load, also when a newer one started meanwhile. */
  private async loaded(): Promise<void> {
    let current: Promise<void>;
    do {
      current = this.loading;
      await current;
    } while (current !== this.loading);
  }

  private create(): W {
    const window = this.createWindow();
    this.guard.attach(window.contents);
    // The page's own titles stay; the folder is added to each.
    window.contents.on('page-title-updated', (event, title) => {
      event.preventDefault();
      this.pageTitle = title;
      this.retitle(window);
    });
    this.retitle(window);
    window.onClose(() => {
      this.lastPath = this.pageOf(window.url());
    });
    window.onClosed(() => {
      this.window = undefined;
      this.options.onClosed?.();
    });
    this.window = window;
    return window;
  }
}
