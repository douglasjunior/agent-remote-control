import { AppUpdateEvent } from './app-update.port.js';
import { ElectronUpdaterAppUpdateAdapter, IAutoUpdater } from './electron-updater-app-update.adapter.js';
import { UnsupportedAppUpdateAdapter } from './unsupported-app-update.adapter.js';


/** electron-updater as it starts: its own `error` listener logs each error event with the stack. */
function createUpdater() {
  const handlers = new Map<string, ((payload: never) => void)[]>();
  const calls: string[] = [];
  const updater: IAutoUpdater = {
    logger: null,
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowDowngrade: true,
    allowPrerelease: true,
    on: ((event: string, listener: (payload: never) => void) => {
      handlers.set(event, [...handlers.get(event) ?? [], listener]);
      return updater;
    }) as IAutoUpdater['on'],
    removeAllListeners: (event: string) => {
      handlers.delete(event);
      return updater;
    },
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
  handlers.set('error', [((error: Error) => updater.logger?.error(`Error: ${error.stack}`)) as never]);
  const emit = (event: string, payload: unknown) => handlers.get(event)?.forEach(listener => listener(payload as never));
  return { updater, emit, calls };
}

describe('ElectronUpdaterAppUpdateAdapter', () => {
  it('should leave every download and install to the app', () => {
    const { updater } = createUpdater();

    new ElectronUpdaterAppUpdateAdapter(updater, () => undefined);

    expect(updater).toMatchObject({ autoDownload: false, autoInstallOnAppQuit: false, allowDowngrade: false, allowPrerelease: false });
  });

  it('should write the first line of the updater\'s warnings and errors to the desktop log, and not its info', () => {
    const { updater } = createUpdater();
    const logged: string[] = [];

    new ElectronUpdaterAppUpdateAdapter(updater, text => logged.push(text));
    updater.logger!.info('Checking for update');
    updater.logger!.warn(new Error('Disk full'));
    updater.logger!.error('Cannot download differentially, fallback to full download: Error: 404\n    at download (updater.js:1:1)');

    expect(logged).toEqual([
      'electron-updater warning: Disk full',
      'electron-updater error: Cannot download differentially, fallback to full download: Error: 404',
    ]);
  });

  it('should leave an error event to the update workflow, without the updater logging it with its stack', () => {
    const { updater, emit } = createUpdater();
    const logged: string[] = [];
    const events: AppUpdateEvent[] = [];

    new ElectronUpdaterAppUpdateAdapter(updater, text => logged.push(text)).onEvent(event => events.push(event));
    emit('error', new Error('offline'));

    expect(logged).toEqual([]);
    expect(events).toEqual([{ kind: 'error', message: 'offline' }]);
  });

  it('should turn the updater events into update events', () => {
    const { updater, emit } = createUpdater();
    const adapter = new ElectronUpdaterAppUpdateAdapter(updater, () => undefined);
    const events: AppUpdateEvent[] = [];
    adapter.onEvent(event => events.push(event));

    emit('update-available', { version: '1.2.0' });
    emit('update-downloaded', { version: '1.2.0' });
    emit('error', new Error('offline'));

    expect(events).toEqual([
      { kind: 'available', version: '1.2.0' },
      { kind: 'downloaded', version: '1.2.0' },
      { kind: 'error', message: 'offline' },
    ]);
  });

  it('should check, download and install through the updater, opening the app again afterwards', async () => {
    const { updater, calls } = createUpdater();
    const adapter = new ElectronUpdaterAppUpdateAdapter(updater, () => undefined);

    await adapter.check();
    await adapter.download();
    await adapter.install();

    expect(calls).toEqual(['check', 'download', 'install false true']);
  });
});

describe('UnsupportedAppUpdateAdapter', () => {
  it('should report no updates and install nothing', async () => {
    const adapter = new UnsupportedAppUpdateAdapter();

    adapter.onEvent();
    await adapter.check();
    await adapter.download();
    await adapter.install();

    expect(adapter.delivery).toBe('none');
  });
});
