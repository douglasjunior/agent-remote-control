import type { AgentInstallOutcome, AgentInstallRecipe, IAgentInstallerPort } from '../ports/agent-installer.port.js';


/** Knows the agents of `recipes`; `outcome` answers each install, which `release` can hold until the spec lets it go. */
export class StubAgentInstaller implements IAgentInstallerPort {
  readonly installs: string[] = [];
  outcome: AgentInstallOutcome = { ok: true };
  release?: Promise<void>;
  /** Runs once an install succeeded, as the installed CLI appearing on the `PATH`. */
  onInstalled: (agentId: string) => void = () => undefined;

  constructor(readonly recipes: Record<string, AgentInstallRecipe> = { stub: { method: 'package' } }) {}

  recipe(agentId: string): AgentInstallRecipe | undefined {
    return this.recipes[agentId];
  }

  async install(agentId: string): Promise<AgentInstallOutcome> {
    this.installs.push(agentId);
    await this.release;
    if (this.outcome.ok) {
      this.onInstalled(agentId);
    }
    return this.outcome;
  }
}
