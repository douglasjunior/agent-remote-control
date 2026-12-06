import { messageOf } from '@agent-remote-control/protocol/server-message';
import { afterEach, describe, expect, it, rs } from '@rstest/core';

import { ArtifactHistoryService } from './artifact-history.service.js';


describe('ArtifactHistoryService', () => {
  afterEach(() => {
    rs.useRealTimers();
  });

  it('should stamp events with the current time and a fresh id, leaving out empty details', () => {
    rs.useFakeTimers({ now: new Date('2026-03-01T10:00:00.000Z') });
    const history = new ArtifactHistoryService();

    const first = history.event({ kind: 'system' }, 'updated', { text: 'Nothing', code: 'artifact.history.commented' }, { changes: [], text: '' });
    const second = history.event({ kind: 'user', channel: 'web' }, 'commented', messageOf('artifact.history.created', { type: 'task', title: 'Cart' }), { changes: [{ field: 'title', to: 'x' }], text: 'Hi' });

    expect(first).toEqual({ id: expect.any(String), at: '2026-03-01T10:00:00.000Z', actor: { kind: 'system' }, kind: 'updated', summary: 'Nothing', code: 'artifact.history.commented' });
    expect(second).toMatchObject({ summary: 'Created task "Cart"', code: 'artifact.history.created', params: { type: 'task', title: 'Cart' }, changes: [{ field: 'title', to: 'x' }], text: 'Hi' });
    expect(second.id).not.toBe(first.id);
    expect(history.now()).toBe('2026-03-01T10:00:00.000Z');
  });
});
