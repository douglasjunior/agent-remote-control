import { ConversationEntryService } from '../services/conversation-entry.service.js';
import { createWebHarness } from '../testing/web-harness.js';

import { CreateConversationUseCase } from './create-conversation.use-case.js';
import { GetConversationHistoryUseCase } from './get-conversation-history.use-case.js';
import { ListConversationsUseCase } from './list-conversations.use-case.js';


describe('conversation query use cases', () => {
  it('should list a created conversation at once and a draft only after its first message takes it', async () => {
    const { store, draftOwners } = createWebHarness();
    const create = new CreateConversationUseCase(store, draftOwners);

    const created = await create.execute('connection');
    const draft = await create.execute('connection', true);
    expect(await new ListConversationsUseCase(store).execute()).toEqual([created]);

    await store.clearDraft(draft.id);
    expect(await new ListConversationsUseCase(store).execute()).toEqual([draft, created]);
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
