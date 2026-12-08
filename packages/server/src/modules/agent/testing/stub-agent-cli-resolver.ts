import type { IAgentCliResolverPort } from '../ports/agent-cli-resolver.port.js';


export class StubAgentCliResolver implements IAgentCliResolverPort {
  constructor(readonly paths: Record<string, string | null> = {}) {}

  resolve(agentId: string): string | null {
    return this.paths[agentId] ?? null;
  }
}
