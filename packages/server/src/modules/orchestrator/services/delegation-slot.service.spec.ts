import { describe, expect, it } from '@rstest/core';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import type { IAgentRegistryPort } from '../ports/agent-registry.port.js';

import { DelegationLimitsConfigService } from './delegation-limits-config.service.js';
import { DelegationSlotService } from './delegation-slot.service.js';


describe('DelegationSlotService', () => {
  const registry = {
    getDelegationContract: (role: string) => (role === 'DEVELOPER' ? { parallelTasks: true } : {}),
  } as unknown as IAgentRegistryPort;
  const slots = (parallel: boolean) => new DelegationSlotService(registry, new DelegationLimitsConfigService(new StubRuntimeSettings({ PARALLEL_DEVELOPERS: parallel })));

  it('should keep a role under its name', () => {
    expect(slots(true).slotOf('QA', 'T-1')).toBe('QA');
    expect(slots(true).slotOf('DEVELOPER')).toBe('DEVELOPER');
    expect(slots(true).slotOf('DEVELOPER', null)).toBe('DEVELOPER');
  });

  it('should keep one agent per task for a role that takes several when the setting is on', () => {
    expect(slots(true).slotOf('DEVELOPER', 'T-1')).toBe('DEVELOPER:T-1');
    expect(slots(true).slotOf('DEVELOPER', 'T-2')).toBe('DEVELOPER:T-2');
  });

  it('should keep one agent per role while the setting is off', () => {
    expect(slots(false).slotOf('DEVELOPER', 'T-1')).toBe('DEVELOPER');
  });
});
