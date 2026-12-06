import { fakeDesktopApi } from '../test/fake-desktop-api.js';

import { desktopApi, isDesktopApp, serverHostname } from './desktop-app.js';


describe('desktop app detection', () => {
  afterEach(() => {
    delete window.arcDesktop;
  });

  it('should tell the desktop renderer by the bridge its preload script exposes', () => {
    const api = fakeDesktopApi();
    window.arcDesktop = api;
    expect(desktopApi()).toBe(api);
    expect(isDesktopApp()).toBe(true);
  });

  it('should treat any other browser as a device that subscribes to push', () => {
    expect(desktopApi()).toBeUndefined();
    expect(isDesktopApp()).toBe(false);
  });

  it('should reach previews on the host of the server address in the desktop app', () => {
    window.arcDesktop = fakeDesktopApi({ address: { url: 'ws://127.0.0.1:4317', token: 't' } });
    expect(serverHostname()).toBe('127.0.0.1');
  });

  it('should reach previews on the host of the page elsewhere', () => {
    expect(serverHostname()).toBe(location.hostname);
    window.arcDesktop = fakeDesktopApi({ address: null });
    expect(serverHostname()).toBe(location.hostname);
  });
});
