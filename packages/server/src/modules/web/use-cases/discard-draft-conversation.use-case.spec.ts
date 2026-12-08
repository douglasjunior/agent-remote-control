import { Logger } from '@nestjs/common';

import { createWebHarness } from '../testing/web-harness.js';

import { DiscardDraftConversationUseCase } from './discard-draft-conversation.use-case.js';
import { SweepAbandonedDraftsUseCase } from './sweep-abandoned-drafts.use-case.js';


describe('DiscardDraftConversationUseCase', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should delete the draft of the connection that created it, and its upload directory', async () => {
    const { store, uploads, draftOwners } = createWebHarness();
    store.seed('web-1');
    store.drafts.add('web-1');
    draftOwners.claim('web-1', 'a');

    await new DiscardDraftConversationUseCase(store, uploads, draftOwners).execute('web-1', 'a');

    expect(await store.exists('web-1')).toBe(false);
    expect(uploads.removedDirectories).toEqual(['.arc-uploads/web-1']);
  });

  it('should leave a draft to the connection that created it', async () => {
    const { store, uploads, draftOwners } = createWebHarness();
    store.seed('web-1');
    store.drafts.add('web-1');
    draftOwners.claim('web-1', 'a');

    await new DiscardDraftConversationUseCase(store, uploads, draftOwners).execute('web-1', 'b');

    expect(await store.exists('web-1')).toBe(true);
    expect(uploads.removedDirectories).toEqual([]);
  });

  it('should keep a conversation that is not a draft, and one that has settings, with their uploads', async () => {
    const { store, uploads, draftOwners } = createWebHarness();
    store.seed('web-started', 'Started', true);
    store.seed('web-configured');
    store.drafts.add('web-configured');
    store.owned.add('web-configured');
    draftOwners.claim('web-started', 'a');
    draftOwners.claim('web-configured', 'a');
    const discard = new DiscardDraftConversationUseCase(store, uploads, draftOwners);

    await discard.execute('web-started', 'a');
    await discard.execute('web-configured', 'a');

    expect([...store.conversations.keys()]).toEqual(['web-started', 'web-configured']);
    expect(uploads.removedDirectories).toEqual([]);
  });

  it.each([new Error('disk'), 'disk'])('should log and go on when the upload directory is not removed: %s', async (failure) => {
    const { store, uploads, draftOwners } = createWebHarness();
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    store.seed('web-1');
    store.drafts.add('web-1');
    uploads.removeDirectory = () => Promise.reject(failure);

    await expect(new DiscardDraftConversationUseCase(store, uploads, draftOwners).discard('web-1')).resolves.toBeUndefined();

    expect(await store.exists('web-1')).toBe(false);
    expect(warn).toHaveBeenCalledWith('draft_uploads_not_removed: web-1: disk');
  });
});

describe('SweepAbandonedDraftsUseCase', () => {
  const DAY = 24 * 60 * 60 * 1000;

  afterEach(() => {
    rs.useRealTimers();
    rs.restoreAllMocks();
  });

  function sweepOf({ store, uploads, draftOwners }: ReturnType<typeof createWebHarness>) {
    return new SweepAbandonedDraftsUseCase(store, new DiscardDraftConversationUseCase(store, uploads, draftOwners));
  }

  it('should delete the flagged drafts older than a day and keep newer drafts, regular and configured conversations', async () => {
    const harness = createWebHarness();
    const { store, uploads } = harness;
    rs.useFakeTimers({ toFake: ['Date'] });
    rs.setSystemTime(new Date('2026-01-01T00:00:00.000Z').getTime() + DAY + 1);
    store.seed('web-old');
    store.drafts.add('web-old');
    store.seed('web-empty');
    store.seed('web-started', 'Started', true);
    store.seed('web-configured');
    store.drafts.add('web-configured');
    store.owned.add('web-configured');
    store.conversations.set('web-new', { ...store.seed('web-new'), createdAt: new Date().toISOString() });
    store.drafts.add('web-new');

    await sweepOf(harness).onModuleInit();

    expect([...store.conversations.keys()]).toEqual(['web-empty', 'web-started', 'web-configured', 'web-new']);
    expect(uploads.removedDirectories).toEqual(['.arc-uploads/web-old']);
  });

  it('should keep a draft created just inside the 24 hour cutoff', async () => {
    const harness = createWebHarness();
    rs.useFakeTimers({ toFake: ['Date'] });
    rs.setSystemTime(new Date('2026-01-01T00:00:00.000Z').getTime() + DAY);
    harness.store.seed('web-edge');
    harness.store.drafts.add('web-edge');

    await sweepOf(harness).onModuleInit();

    expect(await harness.store.exists('web-edge')).toBe(true);
  });

  it('should go on with the next draft when removing the uploads of one fails', async () => {
    const harness = createWebHarness();
    const { store, uploads } = harness;
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    rs.useFakeTimers({ toFake: ['Date'] });
    rs.setSystemTime(new Date('2026-01-01T00:00:00.000Z').getTime() + 2 * DAY);
    for (const id of ['web-1', 'web-2']) {
      store.seed(id);
      store.drafts.add(id);
    }
    const removed: string[] = [];
    uploads.removeDirectory = (directory) => {
      removed.push(directory);
      return directory.endsWith('web-1') ? Promise.reject(new Error('busy')) : Promise.resolve();
    };

    await sweepOf(harness).onModuleInit();

    expect([...store.conversations.keys()]).toEqual([]);
    expect(removed).toEqual(['.arc-uploads/web-1', '.arc-uploads/web-2']);
  });

  it.each([new Error('disk'), 'disk'])('should not fail the start when the sweep fails with %s', async (failure) => {
    const harness = createWebHarness();
    harness.store.draftsCreatedBefore = () => Promise.reject(failure);

    await expect(sweepOf(harness).onModuleInit()).resolves.toBeUndefined();
  });
});
