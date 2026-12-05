import { StubAgentAuthPort } from '../../agent/testing/stub-agent-auth.port.js';
import { StubAgentInstaller } from '../../agent/testing/stub-agent-installer.js';
import { InstallAgentUseCase } from '../../agent/use-cases/install-agent.use-case.js';
import { ListAgentInstallsUseCase } from '../../agent/use-cases/list-agent-installs.use-case.js';
import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebAgentAuthService } from './web-agent-auth.service.js';
import { WebAgentInstallService } from './web-agent-install.service.js';
import { WebConnectionRegistryService } from './web-connection-registry.service.js';


describe('WebAgentInstallService', () => {
  let installer: StubAgentInstaller;
  let agents: StubAgentPortFactory;
  let userPath: StubUserPath;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let service: WebAgentInstallService;

  beforeEach(() => {
    installer = new StubAgentInstaller();
    agents = new StubAgentPortFactory();
    agents.unavailableAgentIds.add('stub');
    installer.onInstalled = agentId => agents.unavailableAgentIds.delete(agentId);
    userPath = new StubUserPath();
    const registry = new WebConnectionRegistryService();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    const agentAuth = new StubAgentAuthPort();
    agentAuth.infos = [{ agentId: 'stub', displayName: 'Stub Agent', status: 'unauthenticated' }];
    service = new WebAgentInstallService(
      new InstallAgentUseCase(installer, agents, userPath),
      new ListAgentInstallsUseCase(installer, agents, userPath),
      registry,
      new WebAgentAuthService(agentAuth, registry),
    );
  });

  const missing = { agentId: 'stub', displayName: 'Stub Agent', installed: false, method: 'package' };
  const installed = { ...missing, installed: true };

  it('should answer the requester with the agents, and on "Check again" read the PATH and the logins again for everyone', async () => {
    await service.list(requester);
    expect(requester.sent).toEqual([{ type: 'agents.installs', agents: [missing] }]);
    expect(userPath.refreshes).toBe(0);

    await service.list(requester, true);

    expect(userPath.refreshes).toBe(1);
    expect(other.sent).toEqual([{ type: 'auth.status', agents: [expect.objectContaining({ agentId: 'stub' })], fetchedAt: expect.any(String) }]);
  });

  it('should tell every connection the install starts and ends, then send the agents and their logins again', async () => {
    await service.install('stub');

    expect(other.sent).toEqual([
      { type: 'agents.install', agentId: 'stub', state: 'installing' },
      { type: 'agents.install', agentId: 'stub', state: 'installed' },
      { type: 'agents.installs', agents: [installed] },
      { type: 'auth.status', agents: [expect.objectContaining({ agentId: 'stub' })], fetchedAt: expect.any(String) },
    ]);
  });

  it('should tell every connection why an install failed, and pass the update on', async () => {
    agents.unavailableAgentIds.clear();
    installer.outcome = { ok: false, error: 'npm failed' };

    await service.install('stub', true);

    expect(installer.installs).toEqual(['stub']);
    expect(other.sent).toEqual([
      { type: 'agents.install', agentId: 'stub', state: 'installing' },
      { type: 'agents.install', agentId: 'stub', state: 'failed', error: 'npm failed' },
      { type: 'agents.installs', agents: [installed] },
    ]);
  });
});
