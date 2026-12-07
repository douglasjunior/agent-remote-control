import { type IArcDesktopApi, isDesktopChangeableSetting } from '@agent-remote-control/protocol/desktop-api';


declare global {
  interface Window {
    /** Set by the desktop app's preload script, and only there. */
    arcDesktop?: IArcDesktopApi;
  }
}

/** The bridge of the desktop app, when the page is its renderer. */
export function desktopApi(): IArcDesktopApi | undefined {
  return window.arcDesktop;
}

/** The desktop app shows native notifications and has no push subscription of its own. */
export function isDesktopApp(): boolean {
  return desktopApi() !== undefined;
}

/** How the desktop app changes a setting it manages for its server through its own flow; `undefined` for any other setting, and in a browser. */
export function desktopSettingChange(key: string): (() => void) | undefined {
  const desktop = desktopApi();
  return desktop && isDesktopChangeableSetting(key) ? () => desktop.changeSetting(key) : undefined;
}

/** The host a preview of a project is reached on: the server's own, which is not the page's host in the desktop app. */
export function serverHostname(): string {
  const address = desktopApi()?.address();
  return address ? new URL(address.url).hostname : location.hostname;
}
