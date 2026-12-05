import { ConversationEntryService } from '../services/conversation-entry.service.js';
import { createWebHarness } from '../testing/web-harness.js';

import { CreateConversationUseCase } from './create-conversation.use-case.js';
import { GetConversationHistoryUseCase } from './get-conversation-history.use-case.js';
import { ListConversationsUseCase } from './list-conversations.use-case.js';


describe('conversation query use cases', () => {
  it('should list a created conversation once it has a message', async () => {
    const { store } = createWebHarness();

    const created = await new CreateConversationUseCase(store).execute();
    expect(await new ListConversationsUseCase(store).execute()).toEqual([]);

    await store.upsertEntry(created.id, { id: 'm', at: created.createdAt, type: 'user_message', text: 'hi' });
    expect(await new ListConversationsUseCase(store).execute()).toEqual([created]);
  });

  it('should return the history with the current state', async () => {
    const { store, events, questions, agentTurn } = createWebHarness();
    store.seed('web-1');
    const entry = { id: 'e', at: '2026-01-01T00:00:00.000Z', type: 'interim' as const, text: 'x' };
    await store.upsertEntry('web-1', entry);
    events.publishState('web-1', 'running');
    events.publishDraft('web-1', 'Working on');

    expect(await new GetConversationHistoryUseCase(store, events, questions, agentTurn, new ConversationEntryService()).execute('web-1')).toEqual({
      entries: [entry],
      start: 0,
      state: 'running',
      draft: 'Working on',
      interrupted: [],
    });
  });
});
