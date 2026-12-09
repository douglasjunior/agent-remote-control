import { type IArcDesktopApi, isDesktopChangeableSetting } from '@agent-remote-control/protocol/desktop-api';
import { supportedLanguageOf } from '@agent-remote-control/protocol/ui-language';

import { DesktopServerConnection } from '../connection/desktop-server-connection.js';

import type { HostApp } from './app-host.js';
import { DesktopAppMicrophone } from './desktop-microphone.js';


/** The address the app's server listens on for its window, which its address names once the server runs. */
const LOOPBACK = '127.0.0.1';

/** The window of the desktop app, with the startup screens it shows until the server runs. */
export type DesktopHostApp = HostApp & {
  readonly startup: Pick<IArcDesktopApi, 'startupState' | 'onStartupState' | 'startupAction'>;
};

/**
 * The window of the desktop app, built from the bridge its preload script exposes: the server is the one the app runs
 * on this computer, and the app shows its notifications, keeps the language, offers the updates, changes the settings
 * it manages and reads the system's permission for the microphone.
 */
export function createDesktopApp(api: IArcDesktopApi): DesktopHostApp {
  return {
    host: {
      kind: 'desktop',
      remote: false,
      onServerMachine: true,
      nativeNotifications: true,
      language: {
        read: () => supportedLanguageOf(api.language()),
        store: language => api.setLanguage(language),
      },
      serverHostname: () => {
        const address = api.address();
        return address === null ? LOOPBACK : new URL(address.url).hostname;
      },
      settingChange: key => (isDesktopChangeableSetting(key) ? () => api.changeSetting(key) : undefined),
      updates: api,
      requests: api,
      microphone: new DesktopAppMicrophone(api),
    },
    connection: new DesktopServerConnection(api),
    basename: '/',
    startup: api,
  };
}
