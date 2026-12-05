import { Logger } from '@nestjs/common';

import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubAgentInstaller } from '../testing/stub-agent-installer.js';

import { InstallAgentUseCase } from './install-agent.use-case.js';
import { InstallListedAgentsUseCase } from './install-listed-agents.use-case.js';


describe('InstallListedAgentsUseCase', () => {
  let installer: StubAgentInstaller;
  let agents: StubAgentPortFactory;
  let useCase: InstallListedAgentsUseCase;
  let warn: ReturnType<typeof rs.spyOn>;

  beforeEach(() => {
    warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    installer = new StubAgentInstaller({ claude: { method: 'bundled' }, agy: { method: 'script' } });
    agents = new StubAgentPortFactory();
    agents.agents = [{ agentId: 'claude', displayName: 'Claude Code' }, { agentId: 'agy', displayName: 'Antigravity' }];
    useCase = new InstallListedAgentsUseCase(new InstallAgentUseCase(installer, agents, new StubUserPath()));
  });

  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should install each listed agent in turn, by its name, logging an unknown one', async () => {
    agents.unavailableAgentIds.add('claude').add('agy');
    installer.onInstalled = agentId => agents.unavailableAgentIds.delete(agentId);

    await useCase.execute(' Claude, ,antigravity,vim ');

    expect(installer.installs).toEqual(['claude', 'agy']);
    expect(warn).toHaveBeenCalledWith('agent_install_skipped: vim: Unknown agent: vim');
  });

  it('should keep an installed agent unless asked to update it', async () => {
    await useCase.execute('claude');
    expect(installer.installs).toEqual([]);

    await useCase.execute('claude', { update: true });
    expect(installer.installs).toEqual(['claude']);
  });

  it('should install nothing for an empty list', async () => {
    await useCase.execute('');

    expect(installer.installs).toEqual([]);
  });
});
