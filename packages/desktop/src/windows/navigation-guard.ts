import { originOf } from './origin.js';


export type NavigationEvent = { preventDefault(): void };

export type WindowOpenDetails = { url: string };

/** The part of a window's web contents the guard watches. */
export interface IGuardedContents {
  on(event: 'will-navigate' | 'will-redirect', listener: (event: NavigationEvent, url: string) => void): void;
  on(event: 'page-title-updated', listener: (event: NavigationEvent, title: string) => void): void;
  on(event: 'will-attach-webview', listener: (event: NavigationEvent) => void): void;
  setWindowOpenHandler(handler: (details: WindowOpenDetails) => { action: 'deny' }): void;
}

/**
 * Keeps the window on the origin of the renderer (`app://arc`, or the development server's): the page is the web app and
 * nothing else. Any other web address, such as the preview's "open in a new tab", an agent login page or a
 * documentation link, opens in the system browser. A `<webview>` is never attached.
 */
export class NavigationGuard {
  constructor(
    private readonly origins: readonly string[],
    private readonly openExternal: (url: string) => void,
  ) {}

  attach(contents: IGuardedContents): void {
    const block = (event: NavigationEvent, url: string) => {
      if (!this.isInternal(url)) {
        event.preventDefault();
        this.openInBrowser(url);
      }
    };
    contents.on('will-navigate', block);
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

  private openInBrowser(url: string): void {
    if (URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol)) {
      this.openExternal(url);
    }
  }
}
