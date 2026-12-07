import { Inject, Injectable } from '@nestjs/common';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { AGENT_CLIS } from '../constants/agent-clis.constant.js';
import { IAgentCliResolverPort } from '../ports/agent-cli-resolver.port.js';
import type {
  AgentProviderInfo,
  IAgentPortFactory,
} from '../ports/agent-port-factory.port.js';
import type { IAgentPort } from '../ports/agent.port.js';

import { AntigravityAdapter } from './antigravity.adapter.js';
import { ClaudeCodeAdapter } from './claude-code.adapter.js';
import { CodexAdapter } from './codex.adapter.js';
import { CopilotAdapter } from './copilot.adapter.js';
import { CursorAdapter } from './cursor.adapter.js';
import { OpenCodeAdapter } from './opencode.adapter.js';


type AgentProvider = AgentProviderInfo & {
  readonly build: () => IAgentPort;
};

const FALLBACK_AGENT_ID = 'agy';

@Injectable()
export class AcpAgentPortFactoryAdapter implements IAgentPortFactory {
  private readonly providers: readonly AgentProvider[];

  constructor(
    @Inject(IAgentCliResolverPort)
    private readonly cliResolver: IAgentCliResolverPort,
    @Inject(IFileSystemPort)
    private readonly fileSystem: IFileSystemPort,
    @Inject(IProcessRunnerPort)
    private readonly processRunner: IProcessRunnerPort,
    @Inject(IUserPathPort)
    private readonly userPath: IUserPathPort,
    @Inject(IRuntimeSettingsPort)
    private readonly settings: IRuntimeSettingsPort,
  ) {
    this.providers = [
      this.provider('agy', () => new AntigravityAdapter(this.cliResolver, this.processRunner)),
      this.provider('claude', () => new ClaudeCodeAdapter(this.cliResolver, this.processRunner)),
      this.provider('copilot', () => new CopilotAdapter(this.cliResolver, this.processRunner)),
      this.provider('codex', () => new CodexAdapter(this.cliResolver, this.processRunner, this.settings)),
      this.provider('cursor', () => new CursorAdapter(this.cliResolver, this.fileSystem, this.processRunner, this.settings)),
      this.provider('opencode', () => new OpenCodeAdapter(this.cliResolver, this.processRunner)),
    ];
  }

  /** Falls back to the first available agent so a fresh conversation starts on one that can run. */
  get defaultAgentId(): string {
    if (this.isAgentAvailable(FALLBACK_AGENT_ID)) {
      return FALLBACK_AGENT_ID;
    }
    return this.listAvailableAgents()[0]?.agentId ?? FALLBACK_AGENT_ID;
  }

  listAgents(): readonly AgentProviderInfo[] {
    return this.providers.map(provider => this.toInfo(provider));
  }

  /** Evaluated on every call, so an agent installed while the application runs appears without a restart. */
  listAvailableAgents(): readonly AgentProviderInfo[] {
    return this.providers
      .filter(provider => this.cliResolver.resolve(provider.agentId) !== null)
      .map(provider => this.toInfo(provider));
  }

  /** A known agent that is missing reads the user's `PATH` again in the background, in case its CLI was just installed. */
  isAgentAvailable(agentId: string): boolean {
    const provider = this.providers.find(candidate => candidate.agentId === agentId);
    if (!provider) {
      return false;
    }
    const available = this.cliResolver.resolve(agentId) !== null;
    if (!available) {
      this.userPath.refreshStale();
    }
    return available;
  }

  create(agentId: string): IAgentPort {
    const provider = this.providers.find(candidate => candidate.agentId === agentId);
    if (!provider) {
      const available = this.providers.map(candidate => candidate.agentId).join(', ');
      throw new Error(`Unknown agent "${agentId}". Available agents: ${available}.`);
    }
    return provider.build();
  }

  private provider(agentId: string, build: () => IAgentPort): AgentProvider {
    return { agentId, displayName: AGENT_CLIS[agentId]!.displayName, build };
  }

  private toInfo({ agentId, displayName }: AgentProvider): AgentProviderInfo {
    return { agentId, displayName };
  }
}
