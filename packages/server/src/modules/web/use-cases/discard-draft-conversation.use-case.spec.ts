import { createWebHarness } from '../testing/web-harness.js';

import { DiscardDraftConversationUseCase } from './discard-draft-conversation.use-case.js';
import { SweepAbandonedDraftsUseCase } from './sweep-abandoned-drafts.use-case.js';


describe('DiscardDraftConversationUseCase', () => {
  it('should delete a draft and its upload directory', async () => {
    const { store, uploads } = createWebHarness();
    store.seed('web-1');

    await new DiscardDraftConversationUseCase(store, uploads).execute('web-1');

    expect(await store.exists('web-1')).toBe(false);
    expect(uploads.removedDirectories).toEqual(['.arc-uploads/web-1']);
  });

  it('should keep a conversation that has a message and its uploads', async () => {
    const { store, uploads } = createWebHarness();
    store.seed('web-1', 'Started', true);

    await new DiscardDraftConversationUseCase(store, uploads).execute('web-1');

    expect(await store.exists('web-1')).toBe(true);
    expect(uploads.removedDirectories).toEqual([]);
  });
});

describe('SweepAbandonedDraftsUseCase', () => {
  const DAY = 24 * 60 * 60 * 1000;

  afterEach(() => {
    rs.useRealTimers();
  });

  it('should delete the drafts older than a day at start and keep newer drafts and started conversations', async () => {
    const { store, uploads } = createWebHarness();
    rs.useFakeTimers({ toFake: ['Date'] });
    rs.setSystemTime(new Date('2026-01-01T00:00:00.000Z').getTime() + DAY + 1);
    store.seed('web-old');
    store.seed('web-started', 'Started', true);
    store.conversations.set('web-new', { ...store.seed('web-new'), createdAt: new Date().toISOString() });

    await new SweepAbandonedDraftsUseCase(store, new DiscardDraftConversationUseCase(store, uploads)).onModuleInit();

    expect([...store.conversations.keys()]).toEqual(['web-started', 'web-new']);
    expect(uploads.removedDirectories).toEqual(['.arc-uploads/web-old']);
  });

  it.each([new Error('disk'), 'disk'])('should not fail the start when the sweep fails with %s', async (failure) => {
    const { store, uploads } = createWebHarness();
    store.draftsCreatedBefore = () => Promise.reject(failure);

    await expect(new SweepAbandonedDraftsUseCase(store, new DiscardDraftConversationUseCase(store, uploads)).onModuleInit()).resolves.toBeUndefined();
  });
});
