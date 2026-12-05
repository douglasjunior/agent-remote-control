import { afterEach, beforeEach, describe, expect, it, rs } from '@rstest/core';

import { StubAgentAuthPort } from '../../agent/testing/stub-agent-auth.port.js';
import type { AgentSettings } from '../models/agent-settings.model.js';
import { StubAgentPortFactory } from '../testing/stub-agent-port-factory.js';
import { StubAgentPort } from '../testing/stub-agent.port.js';

import { AgentCapabilitiesService, CAPABILITIES_CACHE_TTL_MS } from './agent-capabilities.service.js';


describe('AgentCapabilitiesService', () => {
  let ports: StubAgentPort[];
  let factory: StubAgentPortFactory;
  let agentAuth: StubAgentAuthPort;
  let service: AgentCapabilitiesService;

  beforeEach(() => {
    ports = [];
    agentAuth = new StubAgentAuthPort();
    factory = new StubAgentPortFactory((agentId) => {
      const port = new StubAgentPort();
      port.agentName = agentId;
      port.modelsToReturn = {
        availableModels: [
          { modelId: 'm1', name: 'm1', displayName: 'Model 1', description: 'First model' },
          { modelId: 'm2', name: 'm2', displayName: 'Model 2' },
        ],
        currentModelId: 'm1',
      };
      port.effortsByModel = {
        m1: {
          availableEfforts: [{ effortId: 'low', name: 'Low', description: 'Fast' }],
          currentEffortId: 'low',
        },
      };
      ports.push(port);
      return port;
    });
    factory.agents = [
      { agentId: 'stub', displayName: 'Stub Agent' },
      { agentId: 'other', displayName: 'Other Agent' },
    ];
    service = new AgentCapabilitiesService(factory, agentAuth);
  });

  afterEach(() => {
    rs.useRealTimers();
  });

  describe('resolveAgent', () => {
    const settings: AgentSettings = {
      profiles: {
        CEO: {
          agentId: 'other',
          agentName: 'Other Agent',
          modelId: null,
          modelName: null,
          effortId: null,
          effortName: null,
        },
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    it('should return the agent persisted in the settings', () => {
      expect(service.resolveAgent(settings)).toEqual({ id: 'other', name: 'Other Agent' });
    });

    it('should return the factory default agent with its display name when there are no settings', () => {
      expect(service.resolveAgent(null)).toEqual({ id: 'stub', name: 'Stub Agent' });
    });

    it('should fall back to the agent id as name when the default agent is not listed', () => {
      factory.agents = [{ agentId: 'other', displayName: 'Other Agent' }];

      expect(service.resolveAgent(null)).toEqual({ id: 'stub', name: 'stub' });
    });
  });

  describe('listAgentOptions', () => {
    it('should list the available agents', () => {
      expect(service.listAgentOptions()).toEqual([
        { id: 'stub', name: 'Stub Agent' },
        { id: 'other', name: 'Other Agent' },
      ]);
    });

    it('should offer only the agents whose CLI is available', () => {
      factory.unavailableAgentIds.add('stub');

      expect(service.listAgentOptions()).toEqual([{ id: 'other', name: 'Other Agent' }]);
    });

    it('should return an empty list when no agent is available', () => {
      factory.agents = [];

      expect(service.listAgentOptions()).toEqual([]);
    });
  });

  describe('isAgentAvailable', () => {
    it('should follow the factory availability', () => {
      factory.unavailableAgentIds.add('other');

      expect(service.isAgentAvailable('stub')).toBe(true);
      expect(service.isAgentAvailable('other')).toBe(false);
    });
  });

  describe('listModelOptions', () => {
    it('should list the models on a disposable port created for the agent', async () => {
      const options = await service.listModelOptions('other');

      expect(options).toEqual([
        { id: 'm1', name: 'Model 1', description: 'First model' },
        { id: 'm2', name: 'Model 2', description: undefined },
      ]);
      expect(factory.createdAgentIds).toEqual(['other']);
      expect(ports[0]!.connectCalls).toBe(1);
      expect(ports[0]!.connected).toBe(false);
    });

    it('should return an empty list when the agent exposes no models', async () => {
      factory = new StubAgentPortFactory();
      service = new AgentCapabilitiesService(factory, agentAuth);

      await expect(service.listModelOptions('stub')).resolves.toEqual([]);
    });

    it('should disconnect the probe even when the agent fails to connect', async () => {
      const failing = new StubAgentPort();
      failing.errorToThrowOnConnect = new Error('agent down');
      failing.connected = true;
      service = new AgentCapabilitiesService(new StubAgentPortFactory(() => failing), agentAuth);

      await expect(service.listModelOptions('stub')).rejects.toThrow('agent down');
      expect(failing.connected).toBe(false);
    });

    it('should ignore disconnect failures', async () => {
      const port = new StubAgentPort();
      port.disconnect = async () => {
        throw new Error('already gone');
      };
      service = new AgentCapabilitiesService(new StubAgentPortFactory(() => port), agentAuth);

      await expect(service.listModelOptions('stub')).resolves.toEqual([]);
    });
  });

  describe('listEffortOptions', () => {
    it('should list the efforts of a model on a new port for the agent', async () => {
      await service.listModelOptions('other');
      const options = await service.listEffortOptions('other', 'm1');

      expect(options).toEqual([{ id: 'low', name: 'Low', description: 'Fast' }]);
      expect(factory.createdAgentIds).toEqual(['other', 'other']);
      expect(ports[1]!.connected).toBe(false);
    });

    it('should return an empty list when the model exposes no efforts', async () => {
      await expect(service.listEffortOptions('stub', 'm2')).resolves.toEqual([]);
    });
  });

  describe('caching and invalidation', () => {
    it('should reuse cached model and effort lists within the TTL and re-probe after it expires', async () => {
      rs.useFakeTimers({ toFake: ['Date'] });
      rs.setSystemTime(1_000_000);

      await service.listModelOptions('other');
      await service.listModelOptions('other');
      await service.listEffortOptions('other', 'm1');
      await service.listEffortOptions('other', 'm1');
      expect(factory.createdAgentIds).toEqual(['other', 'other']);

      rs.setSystemTime(1_000_000 + CAPABILITIES_CACHE_TTL_MS);
      await service.listModelOptions('other');
      await service.listEffortOptions('other', 'm1');
      expect(factory.createdAgentIds).toEqual(['other', 'other', 'other', 'other']);
    });

    it('should share one in-flight probe across concurrent callers', async () => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      factory = new StubAgentPortFactory(() => {
        const port = new StubAgentPort();
        port.connect = async () => held;
        port.modelsToReturn = { availableModels: [{ modelId: 'm1', name: 'm1', displayName: 'Model 1' }], currentModelId: 'm1' };
        return port;
      });
      service = new AgentCapabilitiesService(factory, agentAuth);

      const first = service.listModelOptions('stub');
      const second = service.listModelOptions('stub');
      release();

      await expect(Promise.all([first, second])).resolves.toEqual([
        [{ id: 'm1', name: 'Model 1', description: undefined }],
        [{ id: 'm1', name: 'Model 1', description: undefined }],
      ]);
      expect(factory.createdAgentIds).toEqual(['stub']);
    });

    it('should not cache a failed probe', async () => {
      let shouldFail = true;
      factory = new StubAgentPortFactory(() => {
        const port = new StubAgentPort();
        if (shouldFail) {
          port.errorToThrowOnConnect = new Error('temporary failure');
        } else {
          port.modelsToReturn = { availableModels: [{ modelId: 'm1', name: 'm1', displayName: 'Model 1' }], currentModelId: 'm1' };
        }
        return port;
      });
      service = new AgentCapabilitiesService(factory, agentAuth);

      await expect(service.listModelOptions('stub')).rejects.toThrow('temporary failure');
      shouldFail = false;
      await expect(service.listModelOptions('stub')).resolves.toEqual([{ id: 'm1', name: 'Model 1', description: undefined }]);
    });

    it('should invalidate only the agent whose auth state changed, and stop listening on destroy', async () => {
      await service.listModelOptions('other');
      await service.listEffortOptions('other', 'm1');
      await service.listModelOptions('stub');

      agentAuth.notifyAuthChange('other');

      await service.listModelOptions('other');
      await service.listEffortOptions('other', 'm1');
      await service.listModelOptions('stub');
      expect(factory.createdAgentIds).toEqual(['other', 'other', 'stub', 'other', 'other']);

      service.onModuleDestroy();
      agentAuth.notifyAuthChange('stub');
      await service.listModelOptions('stub');
      expect(factory.createdAgentIds).toEqual(['other', 'other', 'stub', 'other', 'other']);
    });

    it('should not store an in-flight probe that was invalidated before finishing', async () => {
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let attempt = 0;
      factory = new StubAgentPortFactory(() => {
        attempt++;
        const port = new StubAgentPort();
        if (attempt === 1) {
          port.connect = async () => held;
        }
        port.modelsToReturn = { availableModels: [{ modelId: `m${attempt}`, name: `m${attempt}`, displayName: `Model ${attempt}` }], currentModelId: `m${attempt}` };
        port.effortsByModel = { m1: { availableEfforts: [{ effortId: `e${attempt}`, name: `Effort ${attempt}` }], currentEffortId: `e${attempt}` } };
        return port;
      });
      service = new AgentCapabilitiesService(factory, agentAuth);

      const staleModels = service.listModelOptions('stub');
      const staleEfforts = service.listEffortOptions('stub', 'm1');
      agentAuth.notifyAuthChange('stub');
      release();
      await Promise.all([staleModels, staleEfforts]);

      await expect(service.listModelOptions('stub')).resolves.toEqual([{ id: 'm3', name: 'Model 3', description: undefined }]);
      await expect(service.listEffortOptions('stub', 'm1')).resolves.toEqual([{ id: 'e4', name: 'Effort 4', description: undefined }]);
    });
  });
});
