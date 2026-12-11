import { StubAgentAuthPort } from '../../agent/testing/stub-agent-auth.port.js';
import { ListAgentAvailabilityUseCase } from '../../agent/use-cases/list-agent-availability.use-case.js';
import { StubUserShell } from '../../child-processes/testing/stub-user-shell.js';
import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { FakeClientConnection } from '../testing/fake-client-connection.js';

import { WebAgentAuthService } from './web-agent-auth.service.js';
import { WebAgentAvailabilityService } from './web-agent-availability.service.js';
import { WebConnectionRegistryService } from './web-connection-registry.service.js';


describe('WebAgentAvailabilityService', () => {
  let userShell: StubUserShell;
  let requester: FakeClientConnection;
  let other: FakeClientConnection;
  let service: WebAgentAvailabilityService;

  beforeEach(() => {
    const factory = new StubAgentPortFactory();
    factory.agents = [
      { agentId: 'claude', displayName: 'Claude Code' },
      { agentId: 'codex', displayName: 'OpenAI Codex' },
    ];
    factory.unavailableAgentIds.add('codex');
    userShell = new StubUserShell();
    const registry = new WebConnectionRegistryService();
    requester = new FakeClientConnection('requester');
    other = new FakeClientConnection('other');
    registry.register(requester);
    registry.register(other);
    const agentAuth = new StubAgentAuthPort();
    agentAuth.infos = [{ agentId: 'claude', displayName: 'Claude Code', status: 'unauthenticated' }];
    service = new WebAgentAvailabilityService(
      new ListAgentAvailabilityUseCase(factory, userShell),
      new WebAgentAuthService(agentAuth, registry),
    );
  });

  it('should answer the requester alone with the agents and read no PATH', async () => {
    await service.list(requester);

    expect(requester.sent).toEqual([
      {
        type: 'agents.availability',
        agents: [
          { agentId: 'claude', displayName: 'Claude Code', installed: true, instructionsUrl: 'https://code.claude.com/docs/en/setup' },
          { agentId: 'codex', displayName: 'OpenAI Codex', installed: false, instructionsUrl: 'https://developers.openai.com/codex/cli' },
        ],
      },
    ]);
    expect(userShell.refreshes).toBe(0);
    expect(other.sent).toEqual([]);
  });

  it('should read the PATH again on "Check again" and send the logins to everyone', async () => {
    await service.list(requester, true);

    expect(userShell.refreshes).toBe(1);
    expect(other.sent).toEqual([{ type: 'auth.status', agents: [expect.objectContaining({ agentId: 'claude' })], fetchedAt: expect.any(String) }]);
  });
});
