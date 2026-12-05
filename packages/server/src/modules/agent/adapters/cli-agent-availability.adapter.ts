import { Inject, Injectable } from '@nestjs/common';

import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { AGENT_INSTALL_INSTRUCTIONS } from '../constants/agent-install-instructions.constant.js';
import type { AgentAvailability, IAgentAvailabilityPort } from '../ports/agent-availability.port.js';
import { IAgentPortFactory } from '../ports/agent-port-factory.port.js';
import { IProcessRunnerPort } from '../ports/process-runner.port.js';


/** A CLI that has not printed its version by then is listed without one. */
const VERSION_TIMEOUT_MS = 10_000;

const VERSION = /\d+\.\d+(?:\.\d+)?(?:[-+][\w.]+)?/;

/**
 * Finds each agent's CLI on the `PATH` and asks it for its version. A version is kept by path until a refresh, so
 * listing the agents again runs no CLI.
 */
@Injectable()
export class CliAgentAvailabilityAdapter implements IAgentAvailabilityPort {
  private readonly versions = new Map<string, Promise<string | undefined>>();

  constructor(
    @Inject(IAgentPortFactory) private readonly agents: IAgentPortFactory,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    @Inject(IUserPathPort) private readonly userPath: IUserPathPort,
  ) {}

  async list({ refresh = false }: { readonly refresh?: boolean } = {}): Promise<AgentAvailability[]> {
    if (refresh) {
      await this.userPath.refresh();
      this.versions.clear();
    }
    return Promise.all(this.agents.listAgents().map(async ({ agentId, displayName }) => {
      const path = this.agents.resolveCommand(agentId) ?? undefined;
      const version = path ? await this.version(path) : undefined;
      const instructionsUrl = AGENT_INSTALL_INSTRUCTIONS[agentId];
      return {
        agentId,
        displayName,
        installed: path !== undefined,
        ...(path ? { path } : {}),
        ...(version ? { version } : {}),
        ...(instructionsUrl ? { instructionsUrl } : {}),
      };
    }));
  }

  private version(path: string): Promise<string | undefined> {
    let version = this.versions.get(path);
    if (!version) {
      version = this.readVersion(path);
      this.versions.set(path, version);
    }
    return version;
  }

  private async readVersion(path: string): Promise<string | undefined> {
    try {
      const { exitCode, output } = await this.processRunner.run(path, ['--version'], { signal: AbortSignal.timeout(VERSION_TIMEOUT_MS) });
      return exitCode === 0 ? VERSION.exec(output)?.[0] : undefined;
    } catch {
      return undefined;
    }
  }
}
