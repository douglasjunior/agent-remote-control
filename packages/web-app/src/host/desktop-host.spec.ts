import { DesktopServerConnection } from '../connection/desktop-server-connection.js';
import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { createDesktopApp } from './desktop-host.js';


describe('createDesktopApp', () => {
  it('should reach the server the app runs on this computer, whose notifications the app shows', () => {
    const api = fakeDesktopApi();
    const app = createDesktopApp(api);

    expect(app.connection).toBeInstanceOf(DesktopServerConnection);
    expect(app.basename).toBe('/');
    expect(app.host).toMatchObject({ kind: 'desktop', remote: false, onServerMachine: true, nativeNotifications: true });
    expect(app.host.updates).toBe(api);
    expect(app.host.requests).toBe(api);
    expect(app.startup).toBe(api);
  });

  it('should keep the language in the app', () => {
    const api = fakeDesktopApi({ language: 'pt' });
    const { language } = createDesktopApp(api).host;

    expect(language.read()).toBe('pt');
    language.store('es');

    expect(api.languages).toEqual(['es']);
    expect(language.read()).toBe('es');
  });

  it('should read an unsupported language of the app as no choice', () => {
    expect(createDesktopApp(fakeDesktopApi({ language: 'fr' })).host.language.read()).toBeNull();
  });

  it('should reach previews on the host of the server address, and on loopback while the server is down', () => {
    expect(createDesktopApp(fakeDesktopApi({ address: { url: 'ws://127.0.0.2:4317', token: 't' } })).host.serverHostname()).toBe('127.0.0.2');
    expect(createDesktopApp(fakeDesktopApi({ address: null })).host.serverHostname()).toBe('127.0.0.1');
  });

  it('should change through the app only a setting the app changes itself', () => {
    const api = fakeDesktopApi();
    const { host } = createDesktopApp(api);

    host.settingChange('WORKSPACE_DIR')?.();

    expect(api.settingChanges).toEqual(['WORKSPACE_DIR']);
    expect(host.settingChange('PORT')).toBeUndefined();
  });
});
