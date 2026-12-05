import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';

import { DetachedSupervisorAdapter } from './adapters/detached-supervisor.adapter.js';
import { ProcessIpcSupervisorAdapter } from './adapters/process-ipc-supervisor.adapter.js';
import { HostSupervisorModule } from './host-supervisor.module.js';
import { ISupervisorPort } from './ports/supervisor.port.js';


describe('HostSupervisorModule', () => {
  const originalSend = process.send;
  useTemporaryDataDir();

  afterEach(() => {
    process.send = originalSend;
  });

  it('should talk over IPC when an app forked the server', async () => {
    process.send = () => true;
    const module = await createTestingModule({ imports: [HostSupervisorModule] }).compile();

    expect(module.get(ISupervisorPort)).toBeInstanceOf(ProcessIpcSupervisorAdapter);
    await module.close();
  });

  it('should run detached without an IPC channel', async () => {
    process.send = undefined;
    const module = await createTestingModule({ imports: [HostSupervisorModule] }).compile();

    expect(module.get(ISupervisorPort)).toBeInstanceOf(DetachedSupervisorAdapter);
    await module.close();
  });
});
