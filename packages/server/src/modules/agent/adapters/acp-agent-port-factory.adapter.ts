import { Inject, Injectable } from '@nestjs/common';

import { IUserPathPort } from '../../paths/ports/user-path.port.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import type {
  AgentProviderInfo,
  IAgentPortFactory,
} from '../ports/agent-port-factory.port.js';
import type { IAgentPort } from '../ports/agent.port.js';
import { IFileSystemPort } from '../ports/file-system.port.js';
import { IProcessRunnerPort } from '../ports/process-runner.port.js';

import { AntigravityAdapter } from './antigravity.adapter.js';
import { ClaudeCodeAdapter } from './claude-code.adapter.js';
import { CodexAdapter } from './codex.adapter.js';
import { CopilotAdapter } from './copilot.adapter.js';
import { CURSOR_BINARIES, CursorAdapter } from './cursor.adapter.js';
import { OpenCodeAdapter } from './opencode.adapter.js';


type AgentProvider = AgentProviderInfo & {
  readonly binaries: readonly string[];
  readonly build: () => IAgentPort;
};

const FALLBACK_AGENT_ID = 'agy';

@Injectable()
export class AcpAgentPortFactoryAdapter implements IAgentPortFactory {
  private readonly providers: readonly AgentProvider[];

  constructor(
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
      {
        agentId: 'agy',
        displayName: 'Antigravity',
        binaries: ['agy'],
        build: () => new AntigravityAdapter(this.processRunner),
      },
      {
        agentId: 'claude',
        displayName: 'Claude Code',
        binaries: ['claude'],
        build: () => new ClaudeCodeAdapter(this.fileSystem, this.processRunner),
      },
      {
        agentId: 'copilot',
        displayName: 'GitHub Copilot',
        binaries: ['copilot'],
        build: () => new CopilotAdapter(this.processRunner),
      },
      {
        agentId: 'codex',
        displayName: 'OpenAI Codex',
        binaries: ['codex'],
        build: () => new CodexAdapter(this.fileSystem, this.processRunner),
      },
      {
        agentId: 'cursor',
        displayName: 'Cursor',
        binaries: CURSOR_BINARIES,
        build: () => new CursorAdapter(this.fileSystem, this.processRunner, this.settings),
      },
      {
        agentId: 'opencode',
        displayName: 'OpenCode',
        binaries: ['opencode'],
        build: () => new OpenCodeAdapter(this.processRunner),
      },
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
      .filter(provider => this.hasBinaryInPath(provider))
      .map(provider => this.toInfo(provider));
  }

  /** A known agent that is missing reads the user's `PATH` again in the background, in case its CLI was just installed. */
  isAgentAvailable(agentId: string): boolean {
    const provider = this.providers.find(candidate => candidate.agentId === agentId);
    if (!provider) {
      return false;
    }
    const available = this.hasBinaryInPath(provider);
    if (!available) {
      this.userPath.refreshStale();
    }
    return available;
  }

  resolveCommand(agentId: string): string | null {
    const provider = this.providers.find(candidate => candidate.agentId === agentId);
    for (const binary of provider?.binaries ?? []) {
      const path = this.fileSystem.resolveInPath(binary);
      if (path) {
        return path;
      }
    }
    return null;
  }

  create(agentId: string): IAgentPort {
    const provider = this.providers.find(candidate => candidate.agentId === agentId);
    if (!provider) {
      const available = this.providers.map(candidate => candidate.agentId).join(', ');
      throw new Error(`Unknown agent "${agentId}". Available agents: ${available}.`);
    }
    return provider.build();
  }

  private hasBinaryInPath(provider: AgentProvider): boolean {
    return provider.binaries.some(binary => this.fileSystem.isInPath(binary));
  }

  private toInfo({ agentId, displayName }: AgentProvider): AgentProviderInfo {
    return { agentId, displayName };
  }
}
