import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { AddConversationDraft1795340000000 } from './1795340000000-add-conversation-draft.migration.js';


describe('AddConversationDraft1795340000000', () => {
  it('should add the draft flag, false for the conversations that exist, and remove it on down', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(AddConversationDraft1795340000000);
    const dataSource = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: DATABASE_ENTITIES,
      migrations: DATABASE_MIGRATIONS.slice(0, index),
    });
    await dataSource.initialize();
    try {
      await dataSource.runMigrations();
      await dataSource.query(
        'INSERT INTO "conversation" ("id", "title", "created_at", "updated_at") VALUES (?, ?, ?, ?)',
        ['c1', 'Existing', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'],
      );

      const runner = dataSource.createQueryRunner();
      try {
        const migration = new AddConversationDraft1795340000000();
        await migration.up(runner);

        expect(await dataSource.query('SELECT "draft" FROM "conversation" WHERE "id" = ?', ['c1'])).toEqual([{ draft: 0 }]);

        await migration.down(runner);
        const columns = await dataSource.query('PRAGMA table_info("conversation")') as { name: string }[];
        expect(columns.map(column => column.name)).not.toContain('draft');
        expect(await dataSource.query('SELECT "id" FROM "conversation"')).toEqual([{ id: 'c1' }]);
      } finally {
        await runner.release();
      }
    } finally {
      await dataSource.destroy();
    }
  });
});
