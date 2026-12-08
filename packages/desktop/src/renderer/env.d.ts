import type { IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';


declare global {
  interface Window {
    /** The bridge the window's preload script exposes before the page runs. */
    readonly arcDesktop: IArcDesktopApi;
  }
}
