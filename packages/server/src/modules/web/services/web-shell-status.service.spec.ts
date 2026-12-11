import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebShellStatusService } from './web-shell-status.service.js';


describe('WebShellStatusService', () => {
  const setup = () => {
    const shell = new StubUserShell({}, null, { shell: 'fish', reason: 'unsupported' });
    const registry = new WebConnectionRegistryService();
    const connection = new FakeClientConnection('c1');
    registry.register(connection);
    const service = new WebShellStatusService(shell, registry);
    service.onModuleInit();
    return { shell, connection, service };
  };

  it('should send a connection the problem of the user\'s shell only once the read in flight has ended', async () => {
    const { shell, connection, service } = setup();
    let release!: () => void;
    shell.pending = new Promise<void>((resolve) => {
      release = resolve;
    });

    const sending = service.sendTo(connection);
    await Promise.resolve();
    expect(connection.sent).toEqual([]);
    release();
    await sending;

    expect(connection.sent).toEqual([{ type: 'shell.status', problem: { shell: 'fish', reason: 'unsupported' } }]);
  });

  it('should tell every connection when a later read changes the problem, and nothing when it does not', async () => {
    const { shell, connection, service } = setup();
    await service.sendTo(connection);

    shell.read({ shell: 'fish', reason: 'unsupported' });
    shell.read(null);
    shell.read(null);
    service.onModuleDestroy();
    shell.read({ shell: 'zsh', reason: 'failed' });

    expect(connection.sent).toEqual([
      { type: 'shell.status', problem: { shell: 'fish', reason: 'unsupported' } },
      { type: 'shell.status', problem: null },
    ]);
  });
});
