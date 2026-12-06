import { Logger } from '@nestjs/common';

import { serverEnvironmentOf } from '../../paths/testing/fixed-directories.js';
import { FakeSupervisor } from '../testing/fake-supervisor.js';

import { CONTAINER_RESTART_EXIT_CODE, HostSupervisorService } from './host-supervisor.service.js';


describe('HostSupervisorService', () => {
  let supervisor: FakeSupervisor;
  let close: ReturnType<typeof rs.fn<() => Promise<void>>>;
  let exit: ReturnType<typeof rs.fn<(code: number) => void>>;

  const create = (attached = true, inContainer = false) => {
    supervisor = new FakeSupervisor(attached);
    const environment = Object.assign(serverEnvironmentOf(4317), { runsInContainer: () => inContainer });
    return new HostSupervisorService(supervisor, environment);
  };

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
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

    expect(close).not.toHaveBeenCalled();
    expect(supervisor.listening).toBe(0);
  });
});
