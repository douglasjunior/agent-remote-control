import { describe, expect, it } from '@rstest/core';

import type { AgentLoginEvent } from '../models/agent-auth.model.js';

import { StubAgentAuthPort } from './stub-agent-auth.port.js';


describe('StubAgentAuthPort', () => {
  it('should find the status of the agent it was given and none for the others', async () => {
    const port = new StubAgentAuthPort();
    port.infos = [{ agentId: 'claude', displayName: 'Claude Code', status: 'authenticated' }];

    await expect(port.getStatus('claude')).resolves.toMatchObject({ agentId: 'claude' });
    await expect(port.getStatus('codex')).resolves.toBeUndefined();
  });

  it('should stop delivering the events of a login to a listener that unsubscribed', () => {
    const port = new StubAgentAuthPort();
    const received: AgentLoginEvent[] = [];
    const subscription = port.startLogin('claude', event => received.push(event));

    port.emit('claude', { kind: 'prompt', hint: 'code' });
    subscription.unsubscribe();
    port.emit('claude', { kind: 'completed' });

    expect(received).toEqual([{ kind: 'prompt', hint: 'code' }]);
  });

  it('should notify auth state listeners on completed login and stop after unsubscribe', () => {
    const port = new StubAgentAuthPort();
    const changed: string[] = [];
    const unsubscribe = port.onAuthStateChange(agentId => changed.push(agentId));

    port.emit('claude', { kind: 'completed' });
    port.notifyAuthChange('codex');
    unsubscribe();
    port.emit('claude', { kind: 'completed' });

    expect(changed).toEqual(['claude', 'codex']);
  });
});
