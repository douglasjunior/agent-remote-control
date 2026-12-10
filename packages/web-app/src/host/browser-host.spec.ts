import { WebRtcServerConnection } from '../connection/webrtc-server-connection.js';
import { WebSocketServerConnection } from '../connection/websocket-server-connection.js';
import { browserLanguageStore } from '../i18n/language.js';

import { createBrowserApp, createHostedApp } from './browser-host.js';


const FINGERPRINT = 'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
const INSTANCE = '00010203040506070809';

describe('browser hosts', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('should reach the server of the page over WebSocket, as a browser page of that server', () => {
    const { host, connection, basename } = createBrowserApp();

    expect(connection).toBeInstanceOf(WebSocketServerConnection);
    expect(basename).toBe('/');
    expect(host).toMatchObject({ kind: 'browser', remote: false, nativeNotifications: false, updates: null, requests: null, language: browserLanguageStore });
    expect(host.serverHostname()).toBe(location.hostname);
    expect(host.settingChange('WORKSPACE_DIR')).toBeUndefined();
    expect(host.showsSetting({ key: 'ARC_ENV_FILE', group: 'system', apply: 'restart', envOnly: true, source: 'env', kind: 'text', value: '', defaultValue: '' })).toBe(true);
  });

  it('should place a page opened on a loopback address on the server\'s computer, and another address elsewhere', () => {
    expect(location.hostname).toBe('localhost');
    expect(createBrowserApp().host.onServerMachine).toBe(true);

    rs.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, hostname: '192.168.0.20' });
    expect(createBrowserApp().host.onServerMachine).toBe(false);
    rs.restoreAllMocks();
  });

  it('should reach the host of the remote link over WebRTC under its instance path, from another device', () => {
    history.replaceState(null, '', `/i/${INSTANCE}#fp=${FINGERPRINT}&token=t`);
    const app = createHostedApp();

    expect(app?.connection).toBeInstanceOf(WebRtcServerConnection);
    expect(app?.basename).toBe(`/i/${INSTANCE}`);
    expect(app?.host).toMatchObject({ kind: 'hosted', remote: true, onServerMachine: false, nativeNotifications: false });
    expect(app?.connection.hasAccessToken()).toBe(true);
    expect(localStorage.getItem(`arc.accessToken.${INSTANCE}`)).toBe('t');
  });

  it('should have no host to reach without a remote link', () => {
    expect(createHostedApp()).toBeNull();
  });
});
