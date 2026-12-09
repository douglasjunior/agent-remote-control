import { createAppUpdate } from './app-update.factory.js';
import { IAutoUpdater } from './electron-updater-app-update.adapter.js';
import { MicrosoftStoreAppUpdateDependencies } from './microsoft-store-app-update.adapter.js';


function createUpdater() {
  const updater: IAutoUpdater = {
    logger: null,
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    allowPrerelease: false,
    on: () => updater,
    removeAllListeners: () => updater,
    checkForUpdates: async () => undefined,
    downloadUpdate: async () => undefined,
    quitAndInstall: () => undefined,
  };
  return updater;
}

const store: MicrosoftStoreAppUpdateDependencies = {
  currentVersion: '1.0.0',
  fetch: async () => ({ ok: false, status: 500, json: async () => null }),
  deadline: () => new AbortController().signal,
  openExternal: async () => undefined,
};

describe('createAppUpdate', () => {
  it.each([
    ['macOS', 'darwin', undefined],
    ['Windows', 'win32', undefined],
    ['a Linux AppImage', 'linux', '/home/me/ARC.AppImage'],
  ] as const)('should update an installed app on %s', (_name, platform, appImage) => {
    const updater = createUpdater();

    const port = createAppUpdate({ isPackaged: true, release: true, platform, appImage, createUpdater: () => updater, store, log: () => undefined });

    expect(port.delivery).toBe('download');
    expect(updater.autoDownload).toBe(false);
  });

  it('should not update the app run from source', () => {
    const createUpdaterSpy = rs.fn(createUpdater);

    const log: string[] = [];

    const port = createAppUpdate({ isPackaged: false, release: false, platform: 'darwin', createUpdater: createUpdaterSpy, store, log: text => log.push(text) });

    expect(port.delivery).toBe('none');
    expect(log).toEqual(['Updates are off: the app runs from source']);
    expect(createUpdaterSpy).not.toHaveBeenCalled();
  });

  it.each([
    { platform: 'win32' },
    { platform: 'win32', windowsStore: true },
    { platform: 'linux', appImage: '/tmp/ARC.AppImage' },
  ] as const)('should not update a build that is not a release, whatever else it is (%o)', (install) => {
    const createUpdaterSpy = rs.fn(createUpdater);
    const log: string[] = [];

    const port = createAppUpdate({ isPackaged: true, release: false, ...install, createUpdater: createUpdaterSpy, store, log: text => log.push(text) });

    expect(port.delivery).toBe('none');
    expect(log).toEqual(['Updates are off: this build is not a release']);
    expect(createUpdaterSpy).not.toHaveBeenCalled();
  });

  it('should not update a Linux install outside an AppImage', () => {
    const log: string[] = [];

    const port = createAppUpdate({ isPackaged: true, release: true, platform: 'linux', createUpdater, store, log: text => log.push(text) });

    expect(port.delivery).toBe('none');
    expect(log).toEqual(['Updates are off: on Linux only an AppImage updates itself']);
  });

  it('should leave the installs of a Microsoft Store package to the Store', () => {
    const createUpdaterSpy = rs.fn(createUpdater);

    const port = createAppUpdate({ isPackaged: true, release: true, platform: 'win32', windowsStore: true, createUpdater: createUpdaterSpy, store, log: () => undefined });

    expect(port.delivery).toBe('store');
    expect(createUpdaterSpy).not.toHaveBeenCalled();
  });
});
