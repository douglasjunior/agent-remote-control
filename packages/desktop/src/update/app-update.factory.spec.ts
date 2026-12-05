import { createAppUpdate } from './app-update.factory.js';
import { IAutoUpdater } from './electron-updater-app-update.adapter.js';


function createUpdater() {
  const updater: IAutoUpdater = {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    allowPrerelease: false,
    on: () => updater,
    checkForUpdates: async () => undefined,
    downloadUpdate: async () => undefined,
    quitAndInstall: () => undefined,
  };
  return updater;
}

describe('createAppUpdate', () => {
  it.each([
    ['macOS', 'darwin', undefined],
    ['Windows', 'win32', undefined],
    ['a Linux AppImage', 'linux', '/home/me/ARC.AppImage'],
  ] as const)('should update an installed app on %s', (_name, platform, appImage) => {
    const updater = createUpdater();

    const port = createAppUpdate({ isPackaged: true, platform, appImage, allowPrerelease: true, createUpdater: () => updater });

    expect(port.supported).toBe(true);
    expect(updater.allowPrerelease).toBe(true);
  });

  it('should not update the app run from source', () => {
    const createUpdaterSpy = rs.fn(createUpdater);

    const port = createAppUpdate({ isPackaged: false, platform: 'darwin', allowPrerelease: false, createUpdater: createUpdaterSpy });

    expect(port.supported).toBe(false);
    expect(createUpdaterSpy).not.toHaveBeenCalled();
  });

  it('should not update a Linux install outside an AppImage', () => {
    const port = createAppUpdate({ isPackaged: true, platform: 'linux', allowPrerelease: false, createUpdater });

    expect(port.supported).toBe(false);
  });

  it('should leave the updates of a Microsoft Store package to the Store', () => {
    const createUpdaterSpy = rs.fn(createUpdater);

    const port = createAppUpdate({ isPackaged: true, platform: 'win32', windowsStore: true, allowPrerelease: false, createUpdater: createUpdaterSpy });

    expect(port.supported).toBe(false);
    expect(createUpdaterSpy).not.toHaveBeenCalled();
  });
});
