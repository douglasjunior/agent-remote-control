import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubProcessRunner } from '../testing/stub-process-runner.port.js';

import { CliAgentAvailabilityAdapter } from './cli-agent-availability.adapter.js';


describe('CliAgentAvailabilityAdapter', () => {
  let agents: StubAgentPortFactory;
  let processRunner: StubProcessRunner;
  let userPath: StubUserPath;
  let availability: CliAgentAvailabilityAdapter;

  beforeEach(() => {
    agents = new StubAgentPortFactory();
    agents.agents = [
      { agentId: 'claude', displayName: 'Claude Code' },
      { agentId: 'codex', displayName: 'OpenAI Codex' },
      { agentId: 'custom', displayName: 'Custom' },
    ];
    agents.unavailableAgentIds.add('codex');
    processRunner = new StubProcessRunner();
    processRunner.runResult = async command => (command.endsWith('claude')
      ? { exitCode: 0, output: '2.1.4 (Claude Code)\n' }
      : { exitCode: 0, output: 'no version here' });
    userPath = new StubUserPath();
    availability = new CliAgentAvailabilityAdapter(agents, processRunner, userPath);
  });

  it('should list each agent with its CLI and version, or the vendor instructions when it is missing', async () => {
    expect(await availability.list()).toEqual([
      { agentId: 'claude', displayName: 'Claude Code', installed: true, path: '/usr/local/bin/claude', version: '2.1.4', instructionsUrl: 'https://code.claude.com/docs/en/setup' },
      { agentId: 'codex', displayName: 'OpenAI Codex', installed: false, instructionsUrl: 'https://developers.openai.com/codex/cli' },
      { agentId: 'custom', displayName: 'Custom', installed: true, path: '/usr/local/bin/custom' },
    ]);
    expect(processRunner.runs[0]).toMatchObject({ command: '/usr/local/bin/claude', args: ['--version'], signal: expect.any(AbortSignal) });
    expect(userPath.refreshes).toBe(0);
  });

  it('should ask each CLI for its version once, until a refresh reads the PATH again', async () => {
    await availability.list();
    await availability.list();
    expect(processRunner.runs).toHaveLength(2);

    await availability.list({ refresh: true });
    expect(userPath.refreshes).toBe(1);
    expect(processRunner.runs).toHaveLength(4);
  });

  it('should list a CLI without a version when it fails or cannot run', async () => {
    processRunner.runResult = async (command) => {
      if (command.endsWith('claude')) {
        return { exitCode: 1, output: '1.0.0' };
      }
      throw new Error('spawn EACCES');
    };

    expect((await availability.list()).map(agent => agent.version)).toEqual([undefined, undefined, undefined]);
  });
});
