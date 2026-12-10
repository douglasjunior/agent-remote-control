import type { SettingKey } from './settings.js';


/**
 * What the desktop app's preload script exposes to the renderer as `window.arcDesktop`, and the IPC channels behind it.
 * The preload script cannot import this file (a sandboxed preload loads no module of the app), so it repeats the channel
 * names, and a spec of the desktop package checks that both name the same channels.
 */

/** The origin of the renderer in the packaged app. */
export const DESKTOP_APP_ORIGIN = 'app://arc';

export const DESKTOP_INIT_CHANNEL = 'desktop:init';
export const DESKTOP_ADDRESS_CHANNEL = 'desktop:address';
export const DESKTOP_UPDATE_CHANNEL = 'desktop:update';
export const DESKTOP_NAVIGATE_CHANNEL = 'desktop:navigate';
/** Sent by the app (the tray) for the window to show the share dialog over the page it shows. */
export const DESKTOP_SHARE_CHANNEL = 'desktop:share';
export const DESKTOP_INSTALL_UPDATE_CHANNEL = 'desktop:install-update';
export const DESKTOP_STARTUP_CHANNEL = 'desktop:startup';
export const DESKTOP_STARTUP_ACTION_CHANNEL = 'desktop:startup-action';
/** Sent by the renderer: the person asks to change a setting the app manages (`DESKTOP_CHANGEABLE_SETTINGS`). */
export const DESKTOP_CHANGE_SETTING_CHANNEL = 'desktop:change-setting';
/** Sent by the renderer when its connection to the server is authenticated. */
export const DESKTOP_CONNECTED_CHANNEL = 'desktop:connected';
/** Sent by the renderer when the person chooses the language of the interface. */
export const DESKTOP_LANGUAGE_CHANNEL = 'desktop:language';
/** Asked by the renderer before it records: the system's permission for the app to use the microphone. */
export const DESKTOP_MICROPHONE_CHANNEL = 'desktop:microphone';
/** Sent by the renderer: open the system's microphone privacy settings. */
export const DESKTOP_MICROPHONE_SETTINGS_CHANNEL = 'desktop:microphone-settings';
/** Sent by the development menu: the renderer flips `arc:react-grab-disabled` and reloads. */
export const DESKTOP_TOGGLE_REACT_GRAB_CHANNEL = 'desktop:toggle-react-grab';

/**
 * The settings the app manages for its server (source `app`) that the person changes through the app, which runs its own
 * flow: the projects folder opens the folder dialog, checks the folder and restarts the server on it.
 */
export const DESKTOP_CHANGEABLE_SETTINGS = ['WORKSPACE_DIR'] as const satisfies readonly SettingKey[];
export type DesktopChangeableSetting = (typeof DESKTOP_CHANGEABLE_SETTINGS)[number];

export function isDesktopChangeableSetting(key: unknown): key is DesktopChangeableSetting {
  return DESKTOP_CHANGEABLE_SETTINGS.some(setting => setting === key);
}

/** Where the server the app runs listens, and the token that signs in. */
export type DesktopAddress = {
  /** `ws://127.0.0.1:<port>`; the web channel is `/ws` under it. */
  readonly url: string;
  readonly token: string;
};

/**
 * How the app installs the update on offer: `restart` into the version it downloaded, `move` to Applications first (the
 * app runs elsewhere on macOS, where it cannot replace itself), or `store` through the Microsoft Store, which installs
 * the versions of a Store package.
 */
export type DesktopUpdateAction = 'restart' | 'move' | 'store';

/** What the app knows about updates: `ready` offers the install. */
export type DesktopUpdateState =
  | { readonly kind: 'none' }
  | { readonly kind: 'ready'; readonly version: string; readonly action: DesktopUpdateAction };

/** Why a folder cannot hold the projects, and what is worth a warning; the app and the renderer each write the text in the language in use. */
export const DESKTOP_FOLDER_PROBLEMS = ['notAbsolute', 'systemFolder', 'insideApp', 'notWritable'] as const;
export type DesktopFolderProblem = (typeof DESKTOP_FOLDER_PROBLEMS)[number];
export const DESKTOP_FOLDER_WARNINGS = ['cloudSynced', 'longPath'] as const;
export type DesktopFolderWarning = (typeof DESKTOP_FOLDER_WARNINGS)[number];

/** Why the server is starting again: the person or a setting asked (`restarting`), or it crashed (`stopped`). */
export type DesktopStartingNote = 'restarting' | 'stopped';

/**
 * What the app waits for or asks while the server does not serve the window: before it runs, and once the app stops it
 * for good (`closing`, while the app quits or restarts into an update). The renderer shows a screen for each state but
 * `ready`.
 */
export type DesktopStartupState =
  | { readonly kind: 'starting'; readonly note?: DesktopStartingNote }
  | { readonly kind: 'choose-folder'; readonly suggested: string; readonly problem?: DesktopFolderProblem }
  | { readonly kind: 'missing-folder'; readonly folder: string }
  | { readonly kind: 'error'; readonly lines: readonly string[] }
  | { readonly kind: 'closing' }
  | { readonly kind: 'ready' };

/** What a person can ask of the app on a startup screen; `choose-folder` opens the system's folder dialog. */
export const DESKTOP_STARTUP_ACTIONS = ['use-suggested', 'choose-folder', 'try-again', 'open-logs', 'quit'] as const;
export type DesktopStartupAction = (typeof DESKTOP_STARTUP_ACTIONS)[number];

/** The system the app runs on, whose settings hold its permission for the microphone. */
export type DesktopSystem = 'macos' | 'windows' | 'linux';

/**
 * The system's permission for the app to use the microphone. `state`: `granted`, `denied` by the person (or a policy),
 * `not-determined` until the system asks (macOS before the page records, Windows when the recording starts), or
 * `unrestricted` where the system has no such permission (Linux) or does not report it. `opensSettings`: whether
 * `openMicrophoneSettings` opens the settings that change it.
 */
export type DesktopMicrophone = {
  readonly state: 'granted' | 'denied' | 'not-determined' | 'unrestricted';
  readonly system: DesktopSystem;
  readonly opensSettings: boolean;
};

/** What the renderer gets when it starts. */
export type DesktopInit = {
  /** `null` while the server is not running. */
  readonly address: DesktopAddress | null;
  readonly update: DesktopUpdateState;
  readonly startup: DesktopStartupState;
  /** The language the main process resolved (`en`, `pt` or `es`): the person's choice, else the system's. */
  readonly language: string;
};

export interface IArcDesktopApi {
  /** The server's address now; `null` while it is not running. */
  address(): DesktopAddress | null;
  /** Called with the new address when the server restarts, and with `null` while it is down. Returns the unsubscribe function. */
  onAddressChange(listener: (address: DesktopAddress | null) => void): () => void;
  /** Called with a path of the app that the window must show (a notification was clicked). */
  onNavigate(listener: (path: string) => void): () => void;
  /** Called when the person asks the app (its tray) to open ARC on another device. */
  onShare(listener: () => void): () => void;
  updateState(): DesktopUpdateState;
  onUpdateState(listener: (state: DesktopUpdateState) => void): () => void;
  /**
   * Asks the app to take the action of the update that is `ready`; before a restart that ends turns in progress it
   * confirms with the person.
   */
  installUpdate(): void;
  startupState(): DesktopStartupState;
  onStartupState(listener: (state: DesktopStartupState) => void): () => void;
  /** Answers the question of a startup screen. */
  startupAction(action: DesktopStartupAction): void;
  /** Runs the app's own flow to change a setting it manages for the server. */
  changeSetting(key: DesktopChangeableSetting): void;
  /** Tells the app the connection to the server is authenticated, which its log records. */
  reportConnected(): void;
  /** The language the main process resolved: the person's choice, else the system's. */
  language(): string;
  /** Saves the language of the interface; the tray, the menu and the native notifications follow it. */
  setLanguage(language: string): void;
  /** The system's permission for the app to use the microphone, read now. */
  microphone(): Promise<DesktopMicrophone>;
  /** Opens the system's microphone privacy settings, where `opensSettings` says it can. */
  openMicrophoneSettings(): void;
}
