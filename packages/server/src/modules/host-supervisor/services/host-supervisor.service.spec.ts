import { Logger } from '@nestjs/common';

import { FakeSupervisor } from '../testing/fake-supervisor.js';

import { HostSupervisorService } from './host-supervisor.service.js';


describe('HostSupervisorService', () => {
  let supervisor: FakeSupervisor;
  let service: HostSupervisorService;

  beforeEach(() => {
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    supervisor = new FakeSupervisor();
    service = new HostSupervisorService(supervisor);
  });

  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should close the application and exit with 0 on the first shutdown only', async () => {
    const close = rs.fn(() => Promise.resolve());
    const exit = rs.fn();
    service.bindShutdown(close, exit);

    await supervisor.receive({ type: 'setting', key: 'PORT', value: 1 });
    expect(close).not.toHaveBeenCalled();
    await supervisor.receive({ type: 'shutdown' });
    await supervisor.receive({ type: 'shutdown' });

    expect(close).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
    expect(supervisor.listening).toBe(0);
  });

  it.each([new Error('stuck'), 'stuck'])('should exit with 1 when closing fails with %s', async (failure) => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const exit = rs.fn();
    service.bindShutdown(() => Promise.reject(failure), exit);

    await supervisor.receive({ type: 'shutdown' });

    expect(exit).toHaveBeenCalledWith(1);
    expect(error).toHaveBeenCalledWith('shutdown_failed: stuck');
  });

  it('should report a port another program holds, and nothing for other failures', () => {
    service.reportListenFailure(Object.assign(new Error('in use'), { code: 'EADDRINUSE' }), 4317);
    service.reportListenFailure(new Error('denied'), 80);
    service.reportListenFailure(undefined, 80);

    expect(supervisor.sent).toEqual([{ type: 'portInUse', port: 4317 }]);
  });

  it('should stop listening when the module is destroyed', () => {
    service.onModuleDestroy();
    service.bindShutdown(() => Promise.resolve(), rs.fn());
    service.onModuleDestroy();

    expect(supervisor.listening).toBe(0);
  });
});
