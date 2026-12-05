import { Logger } from '@nestjs/common';

import { serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { RuntimeSettingsService } from '../../settings/services/runtime-settings.service.js';
import { SettingsChangeNotifierService } from '../../settings/services/settings-change-notifier.service.js';
import { FakeSettingChecks } from '../../settings/testing/fake-setting-checks.js';
import { FakeSettingsStore } from '../../settings/testing/fake-settings-store.js';
import { ChangeSettingsUseCase } from '../../settings/use-cases/change-settings.use-case.js';
import { FakeSupervisor } from '../testing/fake-supervisor.js';

import { CONTAINER_RESTART_EXIT_CODE, HostSupervisorService } from './host-supervisor.service.js';


describe('HostSupervisorService', () => {
  let supervisor: FakeSupervisor;
  let store: FakeSettingsStore;
  let runtime: RuntimeSettingsService;
  let notifier: SettingsChangeNotifierService;
  let checks: FakeSettingChecks;
  let close: ReturnType<typeof rs.fn<() => Promise<void>>>;
  let exit: ReturnType<typeof rs.fn<(code: number) => void>>;

  const create = (attached = true, inContainer = false) => {
    supervisor = new FakeSupervisor(attached);
    const environment = Object.assign(serverEnvironmentOf(4317), { runsInContainer: () => inContainer });
    return new HostSupervisorService(supervisor, new ChangeSettingsUseCase(store, runtime, notifier, checks), environment);
  };

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    store = new FakeSettingsStore();
    runtime = new RuntimeSettingsService();
    notifier = new SettingsChangeNotifierService();
    checks = new FakeSettingChecks();
    close = rs.fn(() => Promise.resolve());
    exit = rs.fn();
  });

  afterEach(() => {
    rs.restoreAllMocks();
  });

  describe('shutdown', () => {
    it('should close the application and exit with 0 on the first shutdown only', async () => {
      const service = create();
      service.bindLifecycle(close, exit);

      await supervisor.receive({ type: 'shutdown' });
      await supervisor.receive({ type: 'shutdown' });

      expect(close).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);
    });

    it.each([new Error('stuck'), 'stuck'])('should exit with 1 when closing fails with %s', async (failure) => {
      const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const service = create();
      service.bindLifecycle(() => Promise.reject(failure), exit);

      await supervisor.receive({ type: 'shutdown' });

      expect(exit).toHaveBeenCalledWith(1);
      expect(error).toHaveBeenCalledWith('shutdown_failed: stuck');
    });
  });

  describe('settings', () => {
    it('should save a setting the app sends, and ask the app to restart for one that applies on restart', async () => {
      const service = create();
      service.bindLifecycle(close, exit);

      await supervisor.receive({ type: 'setting', key: 'PORT', value: 4318 });

      expect(runtime.get('PORT')).toBe(4318);
      await rs.waitFor(() => expect(supervisor.sent).toEqual([{ type: 'restart' }]));
    });

    it('should not ask for a restart for a live setting', async () => {
      const service = create();
      service.bindLifecycle(close, exit);

      await supervisor.receive({ type: 'setting', key: 'QUESTION_TIMEOUT_MS', value: 0 });
      await rs.waitFor(() => expect(runtime.get('QUESTION_TIMEOUT_MS')).toBe(0));

      expect(supervisor.sent).toEqual([]);
    });

    it('should not ask for a restart when a restart setting is saved from the settings page', async () => {
      const service = create();
      service.bindLifecycle(close, exit);

      await new ChangeSettingsUseCase(store, runtime, notifier, checks).execute({ values: { PORT: 4318 } });

      expect(supervisor.sent).toEqual([]);
    });

    it('should log a setting it refuses', async () => {
      const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const service = create();
      service.bindLifecycle(close, exit);

      await supervisor.receive({ type: 'setting', key: 'PORT', value: 'soon' });

      expect(warn).toHaveBeenCalledWith(expect.stringContaining('supervisor_setting_refused: PORT:'));
    });
  });

  it('should report a port another program holds only to an app that supervises the server', () => {
    const inUse = Object.assign(new Error('in use'), { code: 'EADDRINUSE' });

    expect(create().reportListenFailure(inUse, 4317)).toBe(true);
    expect(supervisor.sent).toEqual([{ type: 'portInUse', port: 4317 }]);
    expect(create().reportListenFailure(new Error('denied'), 80)).toBe(false);
    expect(create().reportListenFailure(undefined, 80)).toBe(false);
    expect(create(false).reportListenFailure(inUse, 4317)).toBe(false);
  });

  describe('restart', () => {
    it('should ask the app that supervises the server to restart it', async () => {
      const service = create();

      expect(service.canRestart()).toBe(true);
      await expect(service.restart()).resolves.toBe(true);
      expect(supervisor.sent).toEqual([{ type: 'restart' }]);
    });

    it('should exit with a failure code in a container, so any restart policy starts it again', async () => {
      const service = create(false, true);
      service.bindLifecycle(close, exit);

      expect(service.canRestart()).toBe(true);
      await expect(service.restart()).resolves.toBe(true);
      expect(exit).toHaveBeenCalledWith(CONTAINER_RESTART_EXIT_CODE);
    });

    it('should refuse to restart a server nothing would start again', async () => {
      const service = create(false, false);
      service.bindLifecycle(close, exit);

      expect(service.canRestart()).toBe(false);
      await expect(service.restart()).resolves.toBe(false);
      await expect(create(false, true).restart()).resolves.toBe(false);
      expect(close).not.toHaveBeenCalled();
    });
  });

  it('should stop listening when the module is destroyed', async () => {
    const service = create();
    service.bindLifecycle(close, exit);

    service.onModuleDestroy();
    await supervisor.receive({ type: 'shutdown' });
    notifier.notify(['PORT']);

    expect(close).not.toHaveBeenCalled();
    expect(supervisor.listening).toBe(0);
  });
});
