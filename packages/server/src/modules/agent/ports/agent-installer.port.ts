/**
 * How an agent CLI gets onto this machine: `bundled` comes with the server's dependencies and is linked into
 * `AGENT_TOOLS_DIR`, `package` is an npm package installed there, `script` runs the vendor's install script and
 * `manual` only links to the vendor's instructions.
 */
export type AgentInstallMethod = 'bundled' | 'package' | 'script' | 'manual';

export type AgentInstallRecipe = {
  readonly method: AgentInstallMethod;
  /** The vendor's instructions, for a `manual` recipe. */
  readonly instructionsUrl?: string;
};

export type AgentInstallOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

export interface IAgentInstallerPort {
  /** `undefined` for an agent this server cannot install. */
  recipe(agentId: string): AgentInstallRecipe | undefined;
  /** Installs the agent, or installs it again to update it; never rejects. */
  install(agentId: string): Promise<AgentInstallOutcome>;
}

export const IAgentInstallerPort = Symbol('IAgentInstallerPort');
