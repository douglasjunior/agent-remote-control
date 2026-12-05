/** Finds the CLI of an agent on the machine, by the same rule that runs it. */
export interface IAgentCliResolverPort {
  /** The path the agent's adapter runs, or null when its CLI is not installed. */
  resolve(agentId: string): string | null;
}

export const IAgentCliResolverPort = Symbol('IAgentCliResolverPort');
