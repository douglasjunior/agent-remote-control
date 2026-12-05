import { AppUpdateEvent } from './app-update.port.js';
import { ElectronUpdaterAppUpdateAdapter, IAutoUpdater } from './electron-updater-app-update.adapter.js';
import { UnsupportedAppUpdateAdapter } from './unsupported-app-update.adapter.js';


function createUpdater() {
  const handlers = new Map<string, (payload: never) => void>();
  const calls: string[] = [];
  const updater: IAutoUpdater = {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    allowPrerelease: false,
    on: ((event: string, listener: (payload: never) => void) => {
      handlers.set(event, listener);
      return updater;
    }) as IAutoUpdater['on'],
    checkForUpdates: async () => {
      calls.push('check');
    },
    downloadUpdate: async () => {
      calls.push('download');
    },
    quitAndInstall: (silent, forceRunAfter) => {
      calls.push(`install ${silent} ${forceRunAfter}`);
    },
  };
  return { updater, handlers, calls };
}

describe('ElectronUpdaterAppUpdateAdapter', () => {
  it('should leave every download and install to the app', () => {
    const { updater } = createUpdater();

    new ElectronUpdaterAppUpdateAdapter(updater, true);

    expect(updater).toMatchObject({ autoDownload: false, autoInstallOnAppQuit: false, allowDowngrade: false, allowPrerelease: true });
  });

  it('should turn the updater events into update events', () => {
    const { updater, handlers } = createUpdater();
    const adapter = new ElectronUpdaterAppUpdateAdapter(updater, false);
    const events: AppUpdateEvent[] = [];
    adapter.onEvent(event => events.push(event));

    handlers.get('update-available')!({ version: '1.2.0' } as never);
    handlers.get('update-downloaded')!({ version: '1.2.0' } as never);
    handlers.get('error')!(new Error('offline') as never);

    expect(events).toEqual([
      { kind: 'available', version: '1.2.0' },
      { kind: 'downloaded', version: '1.2.0' },
      { kind: 'error', message: 'offline' },
    ]);
  });

  it('should check, download and install through the updater, opening the app again afterwards', async () => {
    const { updater, calls } = createUpdater();
    const adapter = new ElectronUpdaterAppUpdateAdapter(updater, false);

    await adapter.check();
    await adapter.download();
    adapter.install();

    expect(calls).toEqual(['check', 'download', 'install false true']);
  });
});

describe('UnsupportedAppUpdateAdapter', () => {
  it('should report no updates and install nothing', async () => {
    const adapter = new UnsupportedAppUpdateAdapter();

    adapter.onEvent();
    await adapter.check();
    await adapter.download();
    adapter.install();

    expect(adapter.supported).toBe(false);
  });
});
