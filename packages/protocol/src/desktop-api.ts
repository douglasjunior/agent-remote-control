/**
 * What the desktop app's preload script exposes to the renderer as `window.arcDesktop`, and the IPC channels behind it.
 * The preload script cannot import this file (a sandboxed preload loads no module of the app), so it repeats the channel names.
 */

/** The origin of the renderer in the packaged app. */
export const DESKTOP_APP_ORIGIN = 'app://arc';

export const DESKTOP_INIT_CHANNEL = 'desktop:init';
export const DESKTOP_ADDRESS_CHANNEL = 'desktop:address';
export const DESKTOP_UPDATE_CHANNEL = 'desktop:update';
export const DESKTOP_NAVIGATE_CHANNEL = 'desktop:navigate';
export const DESKTOP_RESTART_TO_UPDATE_CHANNEL = 'desktop:restart-to-update';
export const DESKTOP_OPEN_EXTERNAL_CHANNEL = 'desktop:open-external';
/** Sent by the renderer when its connection to the server is authenticated. */
export const DESKTOP_CONNECTED_CHANNEL = 'desktop:connected';
/** Sent by the development menu: the renderer flips `arc:react-grab-disabled` and reloads. */
export const DESKTOP_TOGGLE_REACT_GRAB_CHANNEL = 'desktop:toggle-react-grab';

/** Where the server the app runs listens, and the token that signs in. */
export type DesktopAddress = {
  /** `ws://127.0.0.1:<port>`; the web channel is `/ws` under it. */
  readonly url: string;
  readonly token: string;
};

/** What the app knows about updates: `ready` offers the install (`move`: the app runs outside Applications on macOS). */
export type DesktopUpdateState =
  | { readonly kind: 'none' }
  | { readonly kind: 'ready'; readonly version: string; readonly action: 'restart' | 'move' };

/** What the renderer gets when it starts. */
export type DesktopInit = {
  readonly version: string;
  /** `null` while the server is not running. */
  readonly address: DesktopAddress | null;
  readonly update: DesktopUpdateState;
};

export interface IArcDesktopApi {
  readonly version: string;
  /** The server's address now; `null` while it is not running. */
  address(): DesktopAddress | null;
  /** Called with the new address when the server restarts, and with `null` while it is down. Returns the unsubscribe function. */
  onAddressChange(listener: (address: DesktopAddress | null) => void): () => void;
  /** Called with a path of the app that the window must show (a notification was clicked). */
  onNavigate(listener: (path: string) => void): () => void;
  updateState(): DesktopUpdateState;
  onUpdateState(listener: (state: DesktopUpdateState) => void): () => void;
  /** Installs the update that is `ready`. */
  restartToUpdate(): void;
  /** Opens an http or https address in the system browser. */
  openExternal(url: string): void;
  /** Tells the app the connection to the server is authenticated, which its log records. */
  reportConnected(): void;
}
