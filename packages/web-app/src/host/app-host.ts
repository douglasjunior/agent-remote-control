import type { DesktopSystem, IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';
import type { SettingView } from '@agent-remote-control/protocol/settings';
import type { UiLanguage } from '@agent-remote-control/protocol/ui-language';

import type { IServerConnection } from '../connection/server-connection.js';


/**
 * `browser`: the page a server serves, on its machine or another device of its network. `hosted`: the hosted web app,
 * which reaches a host over remote access. `desktop`: the window of the desktop app, which runs its own server.
 */
export type AppHostKind = 'browser' | 'hosted' | 'desktop';

/** Where the interface language of this device is kept. */
export interface ILanguageStore {
  read(): UiLanguage | null;
  store(language: UiLanguage): void;
}

/**
 * Where the person allows the microphone again: the desktop app's system (the privacy settings of macOS or Windows, the
 * sound settings of Linux), or the browser (its permission for the page, then the system's for the browser).
 */
export type MicrophonePlace = DesktopSystem | 'browser';

/** The microphone is blocked; `openSettings` opens the place where it is allowed, when the page can. */
export type MicrophoneBlocked = {
  readonly state: 'blocked';
  readonly place: MicrophonePlace;
  readonly openSettings?: () => void;
};

/**
 * What the microphone of this device allows before a recording: `ready` (the browser or the system may still ask, and
 * `refusal` says where to allow it if they refuse), or blocked.
 */
export type MicrophonePermission = { readonly state: 'ready'; readonly refusal: MicrophoneBlocked } | MicrophoneBlocked;

/** The microphone of the device the page runs on. */
export interface IMicrophoneAccess {
  /** Reads the permission now, without asking the person. */
  permission(): Promise<MicrophonePermission>;
}

/** What the page can do where it runs. Each entry builds its own, and components read it through `useHost`. */
export type AppHost = {
  readonly kind: AppHostKind;
  /** The page reaches its server through remote access, so a change that cuts remote access off cuts the page off too. */
  readonly remote: boolean;
  /** The page runs on the computer that runs the server, where an installer the server starts opens its window. */
  readonly onServerMachine: boolean;
  /** The app shows the server's notifications itself, so the page subscribes to no push. */
  readonly nativeNotifications: boolean;
  readonly language: ILanguageStore;
  /** The host name that reaches the server, where the preview proxy listens. */
  serverHostname(): string;
  /** The app's own flow to change a setting it manages for the server; `undefined` for any other setting. */
  settingChange(key: string): (() => void) | undefined;
  /** Whether the settings hub lists the setting here. */
  showsSetting(view: SettingView): boolean;
  /** The newer version the app offers and the action that installs it; `null` where the page has no update of its own. */
  readonly updates: Pick<IArcDesktopApi, 'updateState' | 'onUpdateState' | 'installUpdate'> | null;
  /** What the app asks the page to show: a path (a clicked notification) or the share dialog (the tray); `null` elsewhere. */
  readonly requests: Pick<IArcDesktopApi, 'onNavigate' | 'onShare'> | null;
  /** The microphone of this device: whether it is blocked before a recording, and where to allow it. */
  readonly microphone: IMicrophoneAccess;
};

/** What an entry renders: the host, the connection to its server and the base path of its routes. */
export type HostApp = {
  readonly host: AppHost;
  readonly connection: IServerConnection;
  readonly basename: string;
};
