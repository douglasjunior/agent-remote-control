import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubAgentInstaller } from '../testing/stub-agent-installer.js';

import { ListAgentInstallsUseCase } from './list-agent-installs.use-case.js';


describe('ListAgentInstallsUseCase', () => {
  it('should list every agent with whether it is installed and how it installs, reading the PATH only on refresh', async () => {
    const agents = new StubAgentPortFactory();
    agents.agents = [
      { agentId: 'claude', displayName: 'Claude Code' },
      { agentId: 'agy', displayName: 'Antigravity' },
      { agentId: 'future', displayName: 'Future' },
    ];
    agents.unavailableAgentIds.add('agy');
    const installer = new StubAgentInstaller({ claude: { method: 'bundled' }, agy: { method: 'manual', instructionsUrl: 'https://antigravity.google/' } });
    const userPath = new StubUserPath();
    const useCase = new ListAgentInstallsUseCase(installer, agents, userPath);

    expect(await useCase.execute()).toEqual([
      { agentId: 'claude', displayName: 'Claude Code', installed: true, method: 'bundled' },
      { agentId: 'agy', displayName: 'Antigravity', installed: false, method: 'manual', instructionsUrl: 'https://antigravity.google/' },
      { agentId: 'future', displayName: 'Future', installed: true },
    ]);
    expect(userPath.refreshes).toBe(0);

    await useCase.execute({ refresh: true });
    expect(userPath.refreshes).toBe(1);
  });
});
