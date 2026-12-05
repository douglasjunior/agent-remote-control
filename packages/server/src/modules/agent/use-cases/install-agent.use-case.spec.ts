import { Logger } from '@nestjs/common';

import { StubAgentPortFactory } from '../../orchestrator/testing/stub-agent-port-factory.js';
import { StubUserPath } from '../../paths/testing/stub-user-path.js';
import { StubAgentInstaller } from '../testing/stub-agent-installer.js';

import { InstallAgentUseCase } from './install-agent.use-case.js';


describe('InstallAgentUseCase', () => {
  let installer: StubAgentInstaller;
  let agents: StubAgentPortFactory;
  let userPath: StubUserPath;
  let useCase: InstallAgentUseCase;

  beforeEach(() => {
    installer = new StubAgentInstaller();
    agents = new StubAgentPortFactory();
    agents.unavailableAgentIds.add('stub');
    installer.onInstalled = agentId => agents.unavailableAgentIds.delete(agentId);
    userPath = new StubUserPath();
    useCase = new InstallAgentUseCase(installer, agents, userPath);
  });

  it('should install a missing agent and read the PATH again', async () => {
    expect(await useCase.execute('stub')).toEqual({ ok: true });

    expect(installer.installs).toEqual(['stub']);
    expect(userPath.refreshes).toBe(1);
  });

  it('should log a PATH it could not read again and still check the agent', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    userPath.failure = new Error('shell timed out');

    expect(await useCase.execute('stub')).toEqual({ ok: true });
    expect(warn).toHaveBeenCalledWith('agent_install_path_unread: stub: shell timed out');
    warn.mockRestore();
  });

  it('should leave an installed agent alone unless asked to update it', async () => {
    agents.unavailableAgentIds.clear();

    expect(await useCase.execute('stub')).toEqual({ ok: true });
    expect(installer.installs).toEqual([]);

    await useCase.execute('stub', { update: true });
    expect(installer.installs).toEqual(['stub']);
  });

  it('should refuse an agent it does not know or cannot install', async () => {
    agents.agents.push({ agentId: 'other', displayName: 'Other' });

    expect(await useCase.execute('missing')).toEqual({ ok: false, error: 'Unknown agent: missing' });
    expect(await useCase.execute('other')).toEqual({ ok: false, error: 'Unknown agent: other' });
  });

  it('should share an install in progress and start a new one once it ended', async () => {
    let release!: () => void;
    installer.release = new Promise(done => (release = done));

    const first = useCase.execute('stub');
    const second = useCase.execute('stub', { update: true });
    release();

    expect(await first).toEqual({ ok: true });
    expect(await second).toEqual({ ok: true });
    expect(installer.installs).toEqual(['stub']);
    await useCase.execute('stub', { update: true });
    expect(installer.installs).toEqual(['stub', 'stub']);
  });

  it('should pass a failed install on, without reading the PATH', async () => {
    installer.outcome = { ok: false, error: 'npm failed' };

    expect(await useCase.execute('stub')).toEqual({ ok: false, error: 'npm failed' });
    expect(userPath.refreshes).toBe(0);
  });

  it('should say when the installed command is still not on the PATH', async () => {
    installer.onInstalled = () => undefined;

    expect(await useCase.execute('stub')).toEqual({ ok: false, error: expect.stringMatching(/^Stub Agent was installed, but its command is not on the PATH/) });
  });
});
