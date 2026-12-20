import type { ConversationEntry } from '@agent-remote-control/protocol/conversation-entry';
import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';

import { createInMemoryDataSource } from '../../database/testing/in-memory-data-source.js';

import { SqliteConversationStoreAdapter } from './sqlite-conversation-store.adapter.js';


const message = (id: string, text = id): ConversationEntry => ({ id, at: '2026-01-01T00:00:00.000Z', type: 'user_message', text });

describe('SqliteConversationStoreAdapter', () => {
  let dataSource: DataSource;
  let store: SqliteConversationStoreAdapter;

  beforeEach(async () => {
    dataSource = await createInMemoryDataSource();
    store = new SqliteConversationStoreAdapter(dataSource);
  });

  afterEach(async () => {
    rs.useRealTimers();
    rs.restoreAllMocks();
    await dataSource.destroy();
  });

  it('should create conversations with a web- id and the default title', async () => {
    const summary = await store.create();

    expect(summary.id).toMatch(/^web-[0-9a-f-]{36}$/);
    expect(summary.title).toBe('New conversation');
    expect(summary.createdAt).toBe(summary.updatedAt);
    expect(summary).not.toHaveProperty('archivedAt');
    expect(await store.exists(summary.id)).toBe(true);
    expect(await store.exists('web-unknown')).toBe(false);
  });

  it('should list the most recently updated conversation first', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    rs.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const first = await store.create();
    rs.setSystemTime(new Date('2026-01-01T00:00:01.000Z'));
    const second = await store.create();
    await store.upsertEntry(first.id, message('a'));
    await store.upsertEntry(second.id, message('b'));
    rs.setSystemTime(new Date('2026-01-01T00:00:02.000Z'));

    const touched = await store.touch(first.id);

    expect(touched.updatedAt).toBe('2026-01-01T00:00:02.000Z');
    expect((await store.list()).map(summary => summary.id)).toEqual([first.id, second.id]);
  });

  it('should rename and archive without moving the conversation in the list, and restore it', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    rs.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const first = await store.create();
    rs.setSystemTime(new Date('2026-01-01T00:00:01.000Z'));
    const second = await store.create();
    await store.upsertEntry(first.id, message('a'));
    await store.upsertEntry(second.id, message('b'));
    rs.setSystemTime(new Date('2026-01-01T00:00:02.000Z'));

    expect(await store.rename(first.id, 'Renamed')).toEqual({ ...first, title: 'Renamed' });
    expect(await store.archive(first.id, true)).toEqual({ ...first, title: 'Renamed', archivedAt: '2026-01-01T00:00:02.000Z' });
    expect((await store.list()).map(summary => summary.id)).toEqual([second.id, first.id]);
    expect(await store.archive(first.id, false)).toEqual({ ...first, title: 'Renamed' });
  });

  it('should list a conversation with no message but leave out a flagged draft until it is cleared', async () => {
    const empty = await store.create();
    const draft = await store.create(true);

    expect(await store.isDraft(draft.id)).toBe(true);
    expect(await store.isDraft(empty.id)).toBe(false);
    expect(await store.isDraft('web-unknown')).toBe(false);
    expect((await store.list()).map(summary => summary.id)).toEqual([empty.id]);

    expect(await store.clearDraft(draft.id)).toBe(true);
    expect(await store.clearDraft('web-unknown')).toBe(false);
    expect((await store.list()).map(summary => summary.id).sort()).toEqual([draft.id, empty.id].sort());
  });

  it('should delete a flagged draft with its entries but keep every other conversation', async () => {
    const draft = await store.create(true);
    await store.upsertEntry(draft.id, { id: 'r', at: '2026-01-01T00:00:00.000Z', type: 'interim', text: 'x' });
    const empty = await store.create();
    const started = await store.create(true);
    await store.upsertEntry(started.id, message('a'));
    await store.clearDraft(started.id);

    expect(await store.deleteDraft(draft.id)).toBe(true);
    expect(await store.deleteDraft(empty.id)).toBe(false);
    expect(await store.deleteDraft(started.id)).toBe(false);
    expect(await store.deleteDraft('web-unknown')).toBe(false);

    expect(await store.exists(draft.id)).toBe(false);
    expect(await store.exists(empty.id)).toBe(true);
    expect(await store.exists(started.id)).toBe(true);
  });

  it.each([
    ['agent settings', 'INSERT INTO "agent_settings" ("conversation_id", "updated_at") VALUES (?, \'2026-01-01\')'],
    ['a session', 'INSERT INTO "session" ("conversation_id") VALUES (?)'],
    ['a board', 'INSERT INTO "artifact" ("conversation_id", "id", "position", "type", "title", "status", "created_at", "updated_at") VALUES (?, \'T-1\', 0, \'task\', \'t\', \'ready\', \'2026-01-01\', \'2026-01-01\')'],
    ['open work', 'INSERT INTO "open_work" ("conversation_id", "id", "position", "role", "role_name", "summary", "task_spec", "cwd", "round", "root") VALUES (?, \'w\', 0, \'CEO\', \'CEO\', \'s\', \'t\', \'.\', 0, 1)'],
    ['a preview choice', 'INSERT INTO "preview_choice" ("conversation_id", "project", "service") VALUES (?, \'shop\', \'site\')'],
  ])('should keep a flagged draft that already has %s', async (_name, insert) => {
    const { id } = await store.create(true);
    await dataSource.query(insert, [id]);

    expect(await store.draftsCreatedBefore('2999-01-01T00:00:00.000Z')).toEqual([]);
    expect(await store.deleteDraft(id)).toBe(false);
    expect(await store.exists(id)).toBe(true);
  });

  it('should find the flagged drafts created before a cutoff', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    rs.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const old = await store.create(true);
    await store.create();
    const oldStarted = await store.create(true);
    await store.clearDraft(oldStarted.id);
    rs.setSystemTime(new Date('2026-01-03T00:00:00.000Z'));
    await store.create(true);

    expect(await store.draftsCreatedBefore('2026-01-02T00:00:00.000Z')).toEqual([old.id]);
  });

  it('should reject changes to an unknown conversation', async () => {
    await expect(store.rename('web-unknown', 'x')).rejects.toThrow('Unknown conversation: web-unknown');
    await expect(store.archive('web-unknown', true)).rejects.toThrow('Unknown conversation');
    await expect(store.touch('web-unknown')).rejects.toThrow('Unknown conversation');
    await expect(store.history('web-unknown')).rejects.toThrow('Unknown conversation');
    await expect(store.upsertEntry('web-unknown', message('a'))).rejects.toThrow('Unknown conversation');
  });

  it('should replace an entry by id keeping its position and append new ones', async () => {
    const { id } = await store.create();

    expect(await store.upsertEntry(id, message('a'))).toBe(0);
    expect(await store.upsertEntry(id, message('b'))).toBe(1);
    expect(await store.upsertEntry(id, message('a', 'edited'))).toBe(0);
    expect(await store.upsertEntry(id, message('c'))).toBe(2);

    expect(await store.history(id)).toEqual([message('a', 'edited'), message('b'), message('c')]);
  });

  it('should number the entries of each conversation on their own', async () => {
    const first = await store.create();
    const second = await store.create();

    await store.upsertEntry(first.id, message('a'));
    await store.upsertEntry(first.id, message('b'));

    expect(await store.upsertEntry(second.id, message('a'))).toBe(0);
    expect(await store.history(second.id)).toEqual([message('a')]);
  });

  it('should give every entry written at once its own position', async () => {
    const { id } = await store.create();

    const positions = await Promise.all(['a', 'b', 'c', 'd'].map(entryId => store.upsertEntry(id, message(entryId))));

    expect([...positions].sort()).toEqual([0, 1, 2, 3]);
    expect((await store.history(id)).map(entry => entry.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('should keep what a second store over the same database wrote', async () => {
    const { id } = await store.create();
    await store.upsertEntry(id, message('a'));

    const other = new SqliteConversationStoreAdapter(dataSource);

    expect(await other.list()).toHaveLength(1);
    expect(await other.history(id)).toEqual([message('a')]);
  });

  it('should leave out and log an entry that does not match the protocol', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { id } = await store.create();
    await store.upsertEntry(id, message('a'));
    await store.upsertEntry(id, message('b'));
    await store.upsertEntry(id, message('c'));
    await dataSource.query('UPDATE "conversation_entry" SET "payload" = ? WHERE "entry_id" = ?', ['{ broken', 'b']);
    await dataSource.query('UPDATE "conversation_entry" SET "payload" = ? WHERE "entry_id" = ?', ['{"type":"unknown"}', 'c']);

    expect(await store.history(id)).toEqual([message('a')]);
    expect(warn).toHaveBeenCalledWith(`conversation_entry_invalid: ${id}: b`);
    expect(warn).toHaveBeenCalledWith(`conversation_entry_invalid: ${id}: c`);
  });

  it('should have every change written once the call resolves', async () => {
    const { id } = await store.create();
    await store.upsertEntry(id, message('a'));

    await store.flush();

    expect(await dataSource.query('SELECT "entry_id" FROM "conversation_entry"')).toEqual([{ entry_id: 'a' }]);
  });

  it('should drop the history of a conversation with its row', async () => {
    const { id } = await store.create();
    await store.upsertEntry(id, message('a'));

    await dataSource.query('DELETE FROM "conversation" WHERE "id" = ?', [id]);

    expect(await dataSource.query('SELECT COUNT(*) AS "count" FROM "conversation_entry"')).toEqual([{ count: 0 }]);
  });
});
