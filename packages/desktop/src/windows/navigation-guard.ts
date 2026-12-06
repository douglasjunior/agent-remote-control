import { originOf } from './origin.js';


export type PreventableEvent = { preventDefault(): void };

export type NavigationEvent = PreventableEvent & { url: string; isMainFrame: boolean };

export type WindowOpenDetails = { url: string };

/** The listener each event the guard watches takes. */
export type GuardedListeners = {
  'will-frame-navigate': (event: NavigationEvent) => void;
  'will-redirect': (event: NavigationEvent) => void;
  'page-title-updated': (event: PreventableEvent, title: string) => void;
  'will-attach-webview': (event: PreventableEvent) => void;
};

/** The part of a window's web contents the guard watches. */
export interface IGuardedContents {
  on(event: 'will-frame-navigate' | 'will-redirect', listener: GuardedListeners['will-frame-navigate']): void;
  on(event: 'page-title-updated', listener: GuardedListeners['page-title-updated']): void;
  on(event: 'will-attach-webview', listener: GuardedListeners['will-attach-webview']): void;
  setWindowOpenHandler(handler: (details: WindowOpenDetails) => { action: 'deny' }): void;
}

const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Keeps the window on the origin of the renderer (`app://arc`, or the development server's): the page is the web app and
 * nothing else. In the main frame, any other web address, such as an agent login page or a documentation link, opens in the
 * system browser. A subframe may load only a loopback HTTP address, which is where the live preview's proxy listens (its
 * iframe loads and redirects there); any other subframe address is stopped and not opened, since a frame the page did not
 * ask the person to leave is no link they clicked. A `<webview>` is never attached.
 */
export class NavigationGuard {
  constructor(
    private readonly origins: readonly string[],
    private readonly openExternal: (url: string) => void,
  ) {}

  attach(contents: IGuardedContents): void {
    const block = (event: NavigationEvent) => {
      if (event.isMainFrame ? this.isInternal(event.url) : this.isLoopbackHttp(event.url)) {
        return;
      }
      event.preventDefault();
      if (event.isMainFrame) {
        this.openInBrowser(event.url);
      }
    };
    contents.on('will-frame-navigate', block);
    contents.on('will-redirect', block);
    contents.on('will-attach-webview', event => event.preventDefault());
    contents.setWindowOpenHandler(({ url }) => {
      this.openInBrowser(url);
      return { action: 'deny' };
    });
  }

  private isInternal(url: string): boolean {
    const origin = originOf(url);
    return origin !== undefined && this.origins.includes(origin);
  }

  private isLoopbackHttp(url: string): boolean {
    if (!URL.canParse(url)) {
      return false;
    }
    const { protocol, hostname } = new URL(url);
    return protocol === 'http:' && LOOPBACK_HOSTNAMES.has(hostname);
  }

  private openInBrowser(url: string): void {
    if (URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)) {
      this.openExternal(url);
    }
  }
}
