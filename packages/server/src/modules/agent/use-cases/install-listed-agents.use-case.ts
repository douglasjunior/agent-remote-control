import { Injectable, Logger } from '@nestjs/common';

import { InstallAgentUseCase } from './install-agent.use-case.js';


/** The names `ARC_AGENTS` takes, by agent id where they differ. */
const AGENT_NAMES: Readonly<Record<string, string>> = { antigravity: 'agy' };

/**
 * Installs the agents a comma-separated list names (`ARC_AGENTS` of the Docker image: claude, codex, copilot, cursor,
 * antigravity, opencode), one after the other. A failure or an unknown name is logged and the others still install.
 */
@Injectable()
export class InstallListedAgentsUseCase {
  private readonly logger = new Logger(InstallListedAgentsUseCase.name);

  constructor(private readonly installAgent: InstallAgentUseCase) {}

  async execute(list: string, { update = false }: { readonly update?: boolean } = {}): Promise<void> {
    const names = list.split(',').map(name => name.trim().toLowerCase()).filter(Boolean);
    for (const name of names) {
      const outcome = await this.installAgent.execute(AGENT_NAMES[name] ?? name, { update });
      if (!outcome.ok) {
        this.logger.warn(`agent_install_skipped: ${name}: ${outcome.error}`);
      }
    }
  }
}
