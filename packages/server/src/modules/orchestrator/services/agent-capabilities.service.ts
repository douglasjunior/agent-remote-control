import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';

import { IAgentAuthPort } from '../../agent/ports/agent-auth.port.js';
import {
  type AgentProviderInfo,
  IAgentPortFactory,
} from '../../agent/ports/agent-port-factory.port.js';
import type { IAgentPort } from '../../agent/ports/agent.port.js';
import type { AgentOption } from '../models/agent-option.model.js';
import type { AgentSettings } from '../models/agent-settings.model.js';
import { resolveProfile } from '../utils/agent-profile.util.js';


export const CAPABILITIES_CACHE_TTL_MS = 10 * 60_000;

type CachedOptions = {
  readonly options: readonly AgentOption[];
  readonly expiresAt: number;
};

@Injectable()
export class AgentCapabilitiesService implements OnModuleDestroy {
  private readonly modelsCache = new Map<string, CachedOptions>();
  private readonly effortsCache = new Map<string, CachedOptions>();
  private readonly pendingModels = new Map<string, Promise<readonly AgentOption[]>>();
  private readonly pendingEfforts = new Map<string, Promise<readonly AgentOption[]>>();
  private readonly unsubscribeAuth: () => void;

  constructor(
    @Inject(IAgentPortFactory)
    private readonly agentPortFactory: IAgentPortFactory,
    @Inject(IAgentAuthPort)
    agentAuth: IAgentAuthPort,
  ) {
    this.unsubscribeAuth = agentAuth.onAuthStateChange(agentId => this.invalidate(agentId));
  }

  onModuleDestroy(): void {
    this.unsubscribeAuth();
  }

  invalidate(agentId: string): void {
    this.modelsCache.delete(agentId);
    this.pendingModels.delete(agentId);
    const prefix = `${agentId}\n`;
    for (const key of this.effortsCache.keys()) {
      if (key.startsWith(prefix)) {
        this.effortsCache.delete(key);
      }
    }
    for (const key of this.pendingEfforts.keys()) {
      if (key.startsWith(prefix)) {
        this.pendingEfforts.delete(key);
      }
    }
  }

  resolveAgent(settings: AgentSettings | null): AgentOption {
    const profile = settings ? resolveProfile(settings, 'CEO') : undefined;
    if (profile) {
      return { id: profile.agentId, name: profile.agentName };
    }
    const agentId = this.agentPortFactory.defaultAgentId;
    const agent = this.agentPortFactory.listAgents().find(provider => provider.agentId === agentId);
    return { id: agentId, name: agent?.displayName ?? agentId };
  }

  isAgentAvailable(agentId: string): boolean {
    return this.agentPortFactory.isAgentAvailable(agentId);
  }

  listAgentOptions(): readonly AgentOption[] {
    return this.agentPortFactory.listAvailableAgents().map((agent: AgentProviderInfo) => ({
      id: agent.agentId,
      name: agent.displayName,
    }));
  }

  listModelOptions(agentId: string): Promise<readonly AgentOption[]> {
    return this.readCached(this.modelsCache, this.pendingModels, agentId, () =>
      this.withProbe(agentId, async (port) => {
        const models = port.getAvailableModels();
        return (models?.availableModels ?? []).map(model => ({
          id: model.modelId,
          name: model.displayName,
          description: model.description,
        }));
      }));
  }

  listEffortOptions(agentId: string, modelId: string): Promise<readonly AgentOption[]> {
    return this.readCached(this.effortsCache, this.pendingEfforts, `${agentId}\n${modelId}`, () =>
      this.withProbe(agentId, async (port) => {
        const efforts = await port.getAvailableEffortsForModel(modelId);
        return (efforts?.availableEfforts ?? []).map(effort => ({
          id: effort.effortId,
          name: effort.name,
          description: effort.description,
        }));
      }));
  }

  private readCached(
    cache: Map<string, CachedOptions>,
    pending: Map<string, Promise<readonly AgentOption[]>>,
    key: string,
    read: () => Promise<readonly AgentOption[]>,
  ): Promise<readonly AgentOption[]> {
    const cached = cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.options);
    }
    const existing = pending.get(key);
    if (existing) {
      return existing;
    }
    const request = read().then((options) => {
      if (pending.get(key) === request) {
        cache.set(key, { options, expiresAt: Date.now() + CAPABILITIES_CACHE_TTL_MS });
      }
      return options;
    }).finally(() => {
      if (pending.get(key) === request) {
        pending.delete(key);
      }
    });
    pending.set(key, request);
    return request;
  }

  private async withProbe<T>(agentId: string, read: (port: IAgentPort) => Promise<T>): Promise<T> {
    const port = this.agentPortFactory.create(agentId);
    try {
      await port.connect();
      return await read(port);
    } finally {
      await port.disconnect().catch(() => undefined);
    }
  }
}
