import { AccessTokenStore } from '../connection/access-token-store.js';
import { readRemoteLink } from '../connection/remote-link.js';
import { WebRtcServerConnection } from '../connection/webrtc-server-connection.js';
import { WebSocketServerConnection } from '../connection/websocket-server-connection.js';
import { browserLanguageStore } from '../i18n/language.js';

import type { AppHost, HostApp } from './app-host.js';
import { browserMicrophone } from './browser-microphone.js';


const LOOPBACK_HOSTNAMES = ['localhost', '127.0.0.1', '[::1]'];

/**
 * What a browser page can do: no app around it, so it updates with its server, changes no setting outside it, subscribes
 * to push and asks the browser for the microphone.
 */
const BROWSER_PAGE = {
  nativeNotifications: false,
  language: browserLanguageStore,
  serverHostname: () => location.hostname,
  settingChange: () => undefined,
  showsSetting: () => true,
  updates: null,
  requests: null,
  microphone: browserMicrophone,
} satisfies Partial<AppHost>;

/** The page a server serves, which reaches that server over WebSocket at the address it was opened from. */
export function createBrowserApp(): HostApp {
  return {
    host: {
      ...BROWSER_PAGE,
      kind: 'browser',
      remote: false,
      onServerMachine: LOOPBACK_HOSTNAMES.includes(location.hostname),
    },
    connection: new WebSocketServerConnection(new AccessTokenStore()),
    basename: '/',
  };
}

/**
 * The hosted web app, which reaches a host over remote access through WebRTC under `/i/<instance id>`; it has no host
 * to reach without the remote link.
 */
export function createHostedApp(): HostApp | null {
  const link = readRemoteLink();
  if (!link) {
    return null;
  }
  return {
    host: { ...BROWSER_PAGE, kind: 'hosted', remote: true, onServerMachine: false },
    connection: new WebRtcServerConnection(new AccessTokenStore(`arc.accessToken.${link.instanceId}`), link),
    basename: `/i/${link.instanceId}`,
  };
}
