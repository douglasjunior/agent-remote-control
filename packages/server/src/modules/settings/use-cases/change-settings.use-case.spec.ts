import { Logger } from '@nestjs/common';

import { RuntimeSettingsService } from '../services/runtime-settings.service.js';
import { SettingsChangeNotifierService } from '../services/settings-change-notifier.service.js';
import { FakeSettingChecks } from '../testing/fake-setting-checks.js';
import { FakeSettingsStore } from '../testing/fake-settings-store.js';

import { ChangeSettingsUseCase, type SettingsChange } from './change-settings.use-case.js';


describe('ChangeSettingsUseCase', () => {
  let store: FakeSettingsStore;
  let runtime: RuntimeSettingsService;
  let notified: string[][];
  let useCase: ChangeSettingsUseCase;
  let log: ReturnType<typeof rs.spyOn>;
  let checks: FakeSettingChecks;

  beforeEach(() => {
    log = rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    store = new FakeSettingsStore();
    runtime = new RuntimeSettingsService();
    const notifier = new SettingsChangeNotifierService();
    notified = [];
    notifier.onChange(keys => void notified.push([...keys]));
    checks = new FakeSettingChecks();
    useCase = new ChangeSettingsUseCase(store, runtime, notifier, checks);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rs.restoreAllMocks();
  });

  it('should save the parsed values, apply them at once and tell which changed, never logging a value', async () => {
    await expect(useCase.execute({ values: { DISCORD_BOT_TOKEN: '  secret-token ', QUESTION_TIMEOUT_MS: 0 } })).resolves.toEqual({ ok: true });

    await expect(store.load()).resolves.toEqual({ DISCORD_BOT_TOKEN: 'secret-token', QUESTION_TIMEOUT_MS: 0 });
    expect(runtime.get('DISCORD_BOT_TOKEN')).toBe('secret-token');
    await rs.waitFor(() => expect(notified).toEqual([['DISCORD_BOT_TOKEN', 'QUESTION_TIMEOUT_MS']]));
    expect(log).toHaveBeenCalledWith('[Settings Changed] DISCORD_BOT_TOKEN, QUESTION_TIMEOUT_MS');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-token');
  });

  it('should reset a setting to its variable, and tell only the settings whose value changed', async () => {
    rs.stubEnv('QUESTION_TIMEOUT_MS', '1500');
    await useCase.execute({ values: { QUESTION_TIMEOUT_MS: 1500, LOG_RETENTION_DAYS: 7 } });
    await rs.waitFor(() => expect(notified).toEqual([['LOG_RETENTION_DAYS']]));

    await expect(useCase.execute({ reset: ['QUESTION_TIMEOUT_MS', 'LOG_RETENTION_DAYS'] })).resolves.toEqual({ ok: true });

    expect(store.saved).toEqual({});
    expect(runtime.resolve('QUESTION_TIMEOUT_MS')).toEqual({ value: 1500, source: 'env' });
    await rs.waitFor(() => expect(notified).toEqual([['LOG_RETENTION_DAYS'], ['LOG_RETENTION_DAYS']]));
  });

  it('should tell nothing when no value changed', async () => {
    await useCase.execute({ values: { QUESTION_TIMEOUT_MS: 300_000 } });
    await Promise.resolve();

    expect(notified).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    [{ values: { NODE_ENV: 'test' } }, 'Unknown setting: NODE_ENV'],
    [{ reset: ['toString'] }, 'Unknown setting: toString'],
    [{ values: { DATA_DIR: '/data' } }, 'DATA_DIR can only be set with its environment variable'],
    [{ reset: ['WEB_STATIC_DIR'] }, 'WEB_STATIC_DIR can only be set with its environment variable'],
    [{ values: { QUESTION_TIMEOUT_MS: 5 }, reset: ['QUESTION_TIMEOUT_MS'] }, 'QUESTION_TIMEOUT_MS cannot be changed and reset at once'],
    [{ values: { QUESTION_TIMEOUT_MS: -1 } }, 'QUESTION_TIMEOUT_MS: Use 0 or more'],
    [{ values: { DISCORD_GUILD_ID: 'abc' } }, 'DISCORD_GUILD_ID: A server ID is a number of 17 to 20 digits'],
  ])('should refuse %j whole, saving nothing', async (change: SettingsChange, error) => {
    await expect(useCase.execute({ ...change, values: { LOG_RETENTION_DAYS: 7, ...change.values } })).resolves.toMatchObject({ ok: false, error });

    expect(store.saved).toEqual({});
  });

  it.each([
    [{ values: { PORT: 4318 } }, 'PORT'],
    [{ reset: ['WORKSPACE_DIR'] }, 'WORKSPACE_DIR'],
  ])('should refuse %j while the app that runs the server manages it', async (change: SettingsChange, key) => {
    rs.stubEnv('ARC_APP_MANAGED_SETTINGS', 'WORKSPACE_DIR,PORT');

    await expect(useCase.execute(change)).resolves.toMatchObject({ ok: false, error: `${key} is set by the app that runs the server`, code: 'settings.appManaged' });
    expect(store.saved).toEqual({});
  });

  it.each([
    [{ values: { REMOTE_ENABLED: false } }],
    [{ reset: ['REMOTE_ENABLED'] }],
    [{ values: { REMOTE_URL: 'https://other.example.com' } }],
    [{ values: { WEB_ENABLED: false, DISCORD_ENABLED: true, DISCORD_BOT_TOKEN: 'token' } }],
  ])('should refuse %j from a device that reaches the server over remote access', async (change: SettingsChange) => {
    await useCase.execute({ values: { REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com' } });

    await expect(useCase.execute(change, { viaRemote: true })).resolves.toMatchObject({ ok: false, code: 'settings.keepRemote' });
    await expect(useCase.execute(change)).resolves.toEqual({ ok: true });
  });

  it('should let a device on remote access keep remote access as it is and change anything else', async () => {
    await useCase.execute({ values: { REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com' } });

    await expect(useCase.execute({ values: { REMOTE_ENABLED: true, REMOTE_URL: 'https://arc.example.com', WEB_ENABLED: true, LOG_RETENTION_DAYS: 3 } }, { viaRemote: true }))
      .resolves.toEqual({ ok: true });
  });

  it('should reject when the store fails, applying nothing', async () => {
    store.failNextSave = true;

    await expect(useCase.execute({ values: { QUESTION_TIMEOUT_MS: 0 } })).rejects.toThrow('disk full');

    expect(runtime.get('QUESTION_TIMEOUT_MS')).toBe(300_000);
  });

  describe('lock-out', () => {
    it('should refuse to turn the web interface off unless the Discord bot is set up', async () => {
      await expect(useCase.execute({ values: { WEB_ENABLED: false } })).resolves.toMatchObject({
        ok: false,
        error: 'WEB_ENABLED: the web interface off and the Discord bot off would leave no way in. Keep one of them',
      });

      await expect(useCase.execute({ values: { WEB_ENABLED: false, DISCORD_ENABLED: true, DISCORD_BOT_TOKEN: 'token' } })).resolves.toEqual({ ok: true });
      await expect(useCase.execute({ values: { WEB_ENABLED: true } })).resolves.toEqual({ ok: true });
    });

    it('should refuse to turn the Discord bot off while the web interface waits to turn off', async () => {
      await useCase.execute({ values: { WEB_ENABLED: false, DISCORD_ENABLED: true, DISCORD_BOT_TOKEN: 'token' } });

      await expect(useCase.execute({ values: { DISCORD_ENABLED: false } })).resolves.toMatchObject({ ok: false });
      await expect(useCase.execute({ values: { DISCORD_BOT_TOKEN: '' } })).resolves.toMatchObject({ ok: false });
      await expect(useCase.execute({ values: { DISCORD_GUILD_ID: '12345678901234567' } })).resolves.toEqual({ ok: true });
    });

    it('should refuse to listen on loopback only for a device of the network, which it would cut off', async () => {
      await expect(useCase.execute({ values: { HOST: '127.0.0.1' } }, { fromNetwork: true })).resolves.toMatchObject({
        ok: false,
        error: 'HOST: listening on this machine only would cut off this device. Change it from the machine that runs the server',
      });
      await expect(useCase.execute({ values: { HOST: '0.0.0.0' } }, { fromNetwork: true })).resolves.toEqual({ ok: true });
      await expect(useCase.execute({ values: { HOST: '127.0.0.1' } })).resolves.toEqual({ ok: true });
    });

    it('should refuse a reset that turns the web interface off without Discord', async () => {
      rs.stubEnv('WEB_ENABLED', 'false');

      await expect(useCase.execute({ reset: ['WEB_ENABLED'] })).resolves.toMatchObject({ ok: false });
    });

    it('should refuse allowed origins that leave out the origin of the page asking', async () => {
      const context = { crossOrigin: 'https://arc.example.com' };

      await expect(useCase.execute({ values: { WEB_ALLOWED_ORIGINS: 'https://other.example.com' } }, context)).resolves.toMatchObject({
        ok: false,
        error: 'WEB_ALLOWED_ORIGINS: keep https://arc.example.com, the origin of this page, or it could not reach the server again',
      });
      await expect(useCase.execute({ values: { WEB_ALLOWED_ORIGINS: 'https://other.example.com, , https://arc.example.com/' } }, context)).resolves.toEqual({ ok: true });
      await expect(useCase.execute({ values: { WEB_ALLOWED_ORIGINS: '' } })).resolves.toEqual({ ok: true });
    });

    it('should keep the desktop app origin, which the URL standard has no origin for, in the allowed origins', async () => {
      const context = { crossOrigin: 'app://arc' };

      await expect(useCase.execute({ values: { WEB_ALLOWED_ORIGINS: 'https://other.example.com' } }, context)).resolves.toMatchObject({ ok: false });
      await expect(useCase.execute({ values: { WEB_ALLOWED_ORIGINS: 'app://arc,https://other.example.com' } }, context)).resolves.toEqual({ ok: true });
    });

    it('should refuse a port another program holds, but not the one this server listens on', async () => {
      checks.busyPorts.add(4317);

      await expect(useCase.execute({ values: { PORT: 4317 } })).resolves.toMatchObject({ ok: false, error: 'PORT: another program uses port 4317. Choose another one' });
      await expect(useCase.execute({ values: { PORT: 4317 } }, { listeningPort: 4317 })).resolves.toEqual({ ok: true });
      await expect(useCase.execute({ values: { PORT: 4318 } })).resolves.toEqual({ ok: true });
    });

    it('should refuse a projects folder that cannot hold them, and take an empty one as the default', async () => {
      checks.folderProblems.set('/System/x', 'settings.folder.system');

      await expect(useCase.execute({ values: { WORKSPACE_DIR: '/System/x' } })).resolves.toMatchObject({ ok: false, error: 'WORKSPACE_DIR: This is a folder of the system. Choose a folder of your own, such as one in your home folder', code: 'settings.workspaceFolder', params: { detailCode: 'settings.folder.system' } });
      await expect(useCase.execute({ values: { WORKSPACE_DIR: '/Users/me/ARC Projects' } })).resolves.toEqual({ ok: true });
      await expect(useCase.execute({ values: { WORKSPACE_DIR: '' } })).resolves.toEqual({ ok: true });
    });
  });
});
