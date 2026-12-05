import { Inject, Injectable, Logger } from '@nestjs/common';

import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IAgentInstallerPort, type AgentInstallOutcome } from '../ports/agent-installer.port.js';
import { IAgentPortFactory } from '../ports/agent-port-factory.port.js';


/**
 * Installs an agent CLI, or installs it again with `update`, then reads the user's `PATH` again so the agent is
 * available at once. Two requests for one agent share the install in progress.
 */
@Injectable()
export class InstallAgentUseCase {
  private readonly logger = new Logger(InstallAgentUseCase.name);
  private readonly running = new Map<string, Promise<AgentInstallOutcome>>();

  constructor(
    @Inject(IAgentInstallerPort) private readonly installer: IAgentInstallerPort,
    @Inject(IAgentPortFactory) private readonly agents: IAgentPortFactory,
    @Inject(IUserPathPort) private readonly userPath: IUserPathPort,
  ) {}

  execute(agentId: string, { update = false }: { readonly update?: boolean } = {}): Promise<AgentInstallOutcome> {
    const agent = this.agents.listAgents().find(candidate => candidate.agentId === agentId);
    if (!agent || !this.installer.recipe(agentId)) {
      return Promise.resolve({ ok: false, error: `Unknown agent: ${agentId}` });
    }
    const running = this.running.get(agentId);
    if (running) {
      return running;
    }
    if (!update && this.agents.isAgentAvailable(agentId)) {
      return Promise.resolve({ ok: true });
    }
    const install = this.install(agentId, agent.displayName).finally(() => this.running.delete(agentId));
    this.running.set(agentId, install);
    return install;
  }

  private async install(agentId: string, displayName: string): Promise<AgentInstallOutcome> {
    this.logger.log(`[Agent Install] ${agentId}`);
    const outcome = await this.installer.install(agentId);
    if (!outcome.ok) {
      this.logger.warn(`agent_install_failed: ${agentId}: ${outcome.error}`);
      return outcome;
    }
    try {
      await this.userPath.refresh();
    } catch (error) {
      this.logger.warn(`agent_install_path_unread: ${agentId}: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!this.agents.isAgentAvailable(agentId)) {
      return { ok: false, error: `${displayName} was installed, but its command is not on the PATH of the server. Restart the server, or add its folder to your PATH.` };
    }
    return outcome;
  }
}
