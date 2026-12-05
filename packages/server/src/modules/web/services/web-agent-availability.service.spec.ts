import { StubAgentAuthPort } from '../../agent/testing/stub-agent-auth.port.js';
import { StubAgentAvailability } from '../../agent/testing/stub-agent-availability.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebAgentAuthService } from './web-agent-auth.service.js';
import { WebAgentAvailabilityService } from './web-agent-availability.service.js';
import { WebConnectionRegistryService } from './web-connection-registry.service.js';


describe('WebAgentAvailabilityService', () => {
  let availability: StubAgentAvailability;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let service: WebAgentAvailabilityService;

  beforeEach(() => {
    availability = new StubAgentAvailability([
      { agentId: 'claude', displayName: 'Claude Code', installed: true, path: '/usr/local/bin/claude', version: '2.1.4', instructionsUrl: 'https://code.claude.com/docs/en/setup' },
      { agentId: 'custom', displayName: 'Custom', installed: false },
    ]);
    const registry = new WebConnectionRegistryService();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    const agentAuth = new StubAgentAuthPort();
    agentAuth.infos = [{ agentId: 'claude', displayName: 'Claude Code', status: 'unauthenticated' }];
    service = new WebAgentAvailabilityService(availability, new WebAgentAuthService(agentAuth, registry));
  });

  it('should answer the requester with the agents, leaving the path of each CLI on the server', async () => {
    await service.list(requester);

    expect(requester.sent).toEqual([
      {
        type: 'agents.installs',
        agents: [
          { agentId: 'claude', displayName: 'Claude Code', installed: true, version: '2.1.4', instructionsUrl: 'https://code.claude.com/docs/en/setup' },
          { agentId: 'custom', displayName: 'Custom', installed: false },
        ],
      },
    ]);
    expect(availability.lists).toEqual([{ refresh: false }]);
    expect(other.sent).toEqual([]);
  });

  it('should read the PATH again on "Check again" and send the logins to everyone', async () => {
    await service.list(requester, true);

    expect(availability.lists).toEqual([{ refresh: true }]);
    expect(other.sent).toEqual([{ type: 'auth.status', agents: [expect.objectContaining({ agentId: 'claude' })], fetchedAt: expect.any(String) }]);
  });
});
