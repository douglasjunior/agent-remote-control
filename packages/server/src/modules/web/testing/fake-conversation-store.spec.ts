import { describe, expect, it } from '@rstest/core';

import { FakeConversationStore } from './fake-conversation-store.js';


describe('FakeConversationStore', () => {
  it('should reject a change to a conversation it does not hold', async () => {
    const store = new FakeConversationStore();

    await expect(store.rename('missing', 'Title')).rejects.toThrow('Unknown conversation: missing');
  });
});
