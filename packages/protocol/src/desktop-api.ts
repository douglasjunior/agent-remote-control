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
export const DESKTOP_STARTUP_CHANNEL = 'desktop:startup';
export const DESKTOP_STARTUP_ACTION_CHANNEL = 'desktop:startup-action';
/** Invoked by the renderer: opens the folder dialog and answers with the folder chosen, or `null`. */
export const DESKTOP_CHOOSE_FOLDER_CHANNEL = 'desktop:choose-folder';
export const DESKTOP_CONNECTED_CHANNEL = 'desktop:connected';
/** Sent by the renderer when the person chooses the language of the interface. */
export const DESKTOP_LANGUAGE_CHANNEL = 'desktop:language';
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

/** Why a folder cannot hold the projects, and what is worth a warning; the app and the renderer each write the text in the language in use. */
export const DESKTOP_FOLDER_PROBLEMS = ['notAbsolute', 'systemFolder', 'insideApp', 'notWritable'] as const;
export type DesktopFolderProblem = (typeof DESKTOP_FOLDER_PROBLEMS)[number];
export const DESKTOP_FOLDER_WARNINGS = ['cloudSynced', 'longPath'] as const;
export type DesktopFolderWarning = (typeof DESKTOP_FOLDER_WARNINGS)[number];

/** Why the server is starting again: the person or a setting asked (`restarting`), or it crashed (`stopped`). */
export type DesktopStartingNote = 'restarting' | 'stopped';

/** What the app waits for or asks before the server runs; the renderer shows a screen for each state but `ready`. */
export type DesktopStartupState =
  | { readonly kind: 'starting'; readonly note?: DesktopStartingNote }
  | { readonly kind: 'choose-folder'; readonly suggested: string; readonly problem?: DesktopFolderProblem }
  | { readonly kind: 'missing-folder'; readonly folder: string }
  | { readonly kind: 'error'; readonly lines: readonly string[] }
  | { readonly kind: 'ready' };

/** What a person can ask of the app on a startup screen; `choose-folder` opens the system's folder dialog. */
export const DESKTOP_STARTUP_ACTIONS = ['use-suggested', 'choose-folder', 'try-again', 'open-logs', 'quit'] as const;
export type DesktopStartupAction = (typeof DESKTOP_STARTUP_ACTIONS)[number];

/** What the renderer gets when it starts. */
export type DesktopInit = {
  readonly version: string;
  /** `null` while the server is not running. */
  readonly address: DesktopAddress | null;
  readonly update: DesktopUpdateState;
  readonly startup: DesktopStartupState;
  /** The language the person chose (`en`, `pt` or `es`), or `null` while the system's language applies. */
  readonly language: string | null;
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
  startupState(): DesktopStartupState;
  onStartupState(listener: (state: DesktopStartupState) => void): () => void;
  /** Answers the question of a startup screen. */
  startupAction(action: DesktopStartupAction): void;
  /** Opens the system's folder dialog at `startAt` and checks the folder the person picks; `null` when none is chosen. */
  chooseFolder(startAt: string): Promise<string | null>;
  /** Tells the app the connection to the server is authenticated, which its log records. */
  reportConnected(): void;
  /** The language the person chose, or `null` while the system's language applies. */
  language(): string | null;
  /** Saves the language of the interface; the tray, the menu and the native notifications follow it. */
  setLanguage(language: string): void;
}
