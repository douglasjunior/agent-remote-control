import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';

import { createWebHarness } from '../testing/web-harness.js';

import { ListPendingQuestionsUseCase } from './list-pending-questions.use-case.js';


const question = (id: string, at: string, overrides: Partial<Extract<ConversationEntry, { type: 'question' }>> = {}): ConversationEntry => ({
  id,
  at,
  type: 'question',
  askerRole: 'DEVELOPER',
  askerRoleName: 'Developer',
  text: `Question ${id}`,
  options: [],
  number: 1,
  total: 1,
  closed: false,
  ...overrides,
});

describe('ListPendingQuestionsUseCase', () => {
  it('should list the open questions of every conversation with its title, oldest first', async () => {
    const { store, events } = createWebHarness();
    store.seed('web-1', 'First', true);
    store.seed('web-2', 'Second', true);
    await events.publishEntry('web-1', question('q2', '2026-01-02T00:00:00.000Z', { projectName: 'web' }));
    await events.publishEntry('web-2', question('q1', '2026-01-01T00:00:00.000Z'));
    const titles = new Map((await store.list()).map(({ id, title }) => [id, title]));

    expect(await new ListPendingQuestionsUseCase(events, store).execute()).toEqual([
      {
        conversationId: 'web-2',
        conversationTitle: titles.get('web-2'),
        entryId: 'q1',
        askerRoleName: 'Developer',
        text: 'Question q1',
        askedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        conversationId: 'web-1',
        conversationTitle: titles.get('web-1'),
        entryId: 'q2',
        askerRoleName: 'Developer',
        projectName: 'web',
        text: 'Question q2',
        askedAt: '2026-01-02T00:00:00.000Z',
      },
    ]);
  });

  it('should leave out a question once it is closed', async () => {
    const { store, events } = createWebHarness();
    store.seed('web-1');
    await events.publishEntry('web-1', question('q1', '2026-01-01T00:00:00.000Z'));
    await events.publishEntry('web-1', question('q1', '2026-01-01T00:00:00.000Z', { closed: true }));

    expect(await new ListPendingQuestionsUseCase(events, store).execute()).toEqual([]);
  });

  it('should leave out a question whose conversation the store no longer lists', async () => {
    const { store, events } = createWebHarness();
    await events.publishEntry('gone', question('q1', '2026-01-01T00:00:00.000Z'));

    expect(await new ListPendingQuestionsUseCase(events, store).execute()).toEqual([]);
  });
});
