import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { AGENT_CLIS } from '../constants/agent-clis.constant.js';
import { AGENT_INSTALL_INSTRUCTIONS } from '../constants/agent-install-instructions.constant.js';

import { ListAgentAvailabilityUseCase } from './list-agent-availability.use-case.js';


describe('ListAgentAvailabilityUseCase', () => {
  let factory: StubAgentPortFactory;
  let userPath: StubUserPath;
  let useCase: ListAgentAvailabilityUseCase;

  beforeEach(() => {
    factory = new StubAgentPortFactory();
    factory.agents = [
      { agentId: 'claude', displayName: 'Claude Code' },
      { agentId: 'cursor', displayName: 'Cursor' },
    ];
    factory.unavailableAgentIds.add('cursor');
    userPath = new StubUserPath();
    useCase = new ListAgentAvailabilityUseCase(factory, userPath);
  });

  it('should list every agent with whether it is installed and its instructions', async () => {
    await expect(useCase.execute()).resolves.toEqual([
      { agentId: 'claude', displayName: 'Claude Code', installed: true, instructionsUrl: AGENT_INSTALL_INSTRUCTIONS.claude },
      { agentId: 'cursor', displayName: 'Cursor', installed: false, instructionsUrl: AGENT_INSTALL_INSTRUCTIONS.cursor },
    ]);
    expect(userPath.refreshes).toBe(0);
    expect(userPath.settles).toBe(1);
  });

  it('should read the PATH before listing on refresh', async () => {
    const order: string[] = [];
    userPath.refresh = async () => {
      order.push('refresh');
    };
    factory.listAvailableAgents = () => {
      order.push('list');
      return [];
    };

    await useCase.execute({ refresh: true });

    expect(order).toEqual(['refresh', 'list']);
  });

  it('should have the instructions URL of every agent', () => {
    for (const agentId of Object.keys(AGENT_CLIS)) {
      expect(AGENT_INSTALL_INSTRUCTIONS[agentId]).toMatch(/^https:\/\//);
    }
  });
});
