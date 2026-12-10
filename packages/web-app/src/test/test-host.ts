import type { IArcDesktopApi } from '@agent-remote-control/protocol/desktop-api';

import type { AppHost } from '../host/app-host.js';
import { createDesktopApp } from '../host/desktop-host.js';
import { browserLanguageStore } from '../i18n/language.js';

import { FakeMicrophone } from './fake-microphone.js';


/** The host of a page a server serves on its own machine, with what a spec changes. */
export function browserHost(overrides: Partial<AppHost> = {}): AppHost {
  return {
    kind: 'browser',
    remote: false,
    onServerMachine: true,
    nativeNotifications: false,
    language: browserLanguageStore,
    serverHostname: () => location.hostname,
    settingChange: () => undefined,
    showsSetting: () => true,
    updates: null,
    requests: null,
    microphone: new FakeMicrophone(),
    ...overrides,
  };
}

/** The hosted web app, which reaches its host over remote access from another device. */
export function hostedHost(): AppHost {
  return browserHost({ kind: 'hosted', remote: true, onServerMachine: false });
}

/** The window of the desktop app over a bridge, a fake one in specs. */
export function desktopHost(api: IArcDesktopApi): AppHost {
  return createDesktopApp(api).host;
}
