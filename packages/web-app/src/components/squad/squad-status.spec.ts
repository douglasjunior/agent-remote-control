import { describe, expect, it } from '@rstest/core';

import type { TeamMember } from '../../conversations/team-state.js';

import { squadNeedsAttention, squadStatus } from './squad-status.js';


const member = (role: string, state: TeamMember['state']): TeamMember => ({ role, roleName: role, state, steps: 0 });

describe('squadStatus', () => {
  it('should be ready when everyone is idle', () => {
    expect(squadStatus([member('CEO', 'idle'), member('DEVELOPER', 'idle')]))
      .toEqual({ live: false, working: 0, waiting: false, stopped: 0, idle: 'ready' });
  });

  it('should tally the agents at work', () => {
    expect(squadStatus([member('CEO', 'idle'), member('DEVELOPER', 'working'), member('GIT_OPS', 'working')]))
      .toEqual({ live: true, working: 2, waiting: false, stopped: 0, idle: 'ready' });
  });

  it('should tell a question for the user', () => {
    expect(squadStatus([member('DEVELOPER', 'working'), member('PRODUCT_OWNER', 'waiting')]))
      .toEqual({ live: true, working: 1, waiting: true, stopped: 0, idle: 'ready' });
  });

  it('should tell the answer was delivered once the CEO is done', () => {
    expect(squadStatus([member('CEO', 'done'), member('DEVELOPER', 'done')]).idle).toBe('delivered');
  });

  it('should tell something failed', () => {
    expect(squadStatus([member('CEO', 'idle'), member('DEVELOPER', 'failed')]).idle).toBe('failed');
  });

  it('should count the agents that stopped, without counting as live', () => {
    const stopped = { ...member('DEVELOPER', 'idle'), interruptedWorkId: 'w' };

    expect(squadStatus([member('CEO', 'idle'), stopped])).toMatchObject({ live: false, stopped: 1 });
    expect(squadStatus([member('CEO', 'working'), stopped])).toMatchObject({ live: true, working: 1, stopped: 1 });
  });
});

describe('squadNeedsAttention', () => {
  it('should be true for an agent waiting for the user', () => {
    expect(squadNeedsAttention([member('DEVELOPER', 'working'), member('PRODUCT_OWNER', 'waiting')])).toBe(true);
  });

  it('should be true for work a restart stopped', () => {
    expect(squadNeedsAttention([{ ...member('DEVELOPER', 'idle'), interruptedWorkId: 'w' }])).toBe(true);
  });

  it('should be false while everyone works, finished or rests', () => {
    expect(squadNeedsAttention([member('DEVELOPER', 'working'), member('CEO', 'done')])).toBe(false);
  });
});
