import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { DropProjectRecordedBy1795310000000 } from './1795310000000-drop-project-recorded-by.migration.js';


describe('DropProjectRecordedBy1795310000000', () => {
  it('should drop the recorded_by column, keep the commands, and add the column back on undo', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(DropProjectRecordedBy1795310000000);
    const before = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: DATABASE_ENTITIES,
      migrations: DATABASE_MIGRATIONS.slice(0, index),
    });
    await before.initialize();
    try {
      await before.runMigrations();
      await before.query('INSERT INTO "project_settings" ("project", "dev_command", "recorded_by") VALUES (?, ?, ?)', ['shop', 'pnpm dev --port {port}', 'user']);

      await new DropProjectRecordedBy1795310000000().up(before.createQueryRunner());

      const columns = await before.query('PRAGMA table_info("project_settings")') as { name: string }[];
      expect(columns.map(column => column.name)).not.toContain('recorded_by');
      expect(await before.query('SELECT "dev_command" FROM "project_settings" WHERE "project" = ?', ['shop'])).toEqual([{ dev_command: 'pnpm dev --port {port}' }]);

      await new DropProjectRecordedBy1795310000000().down(before.createQueryRunner());
      expect((await before.query('PRAGMA table_info("project_settings")') as { name: string }[]).map(column => column.name)).toContain('recorded_by');
    } finally {
      await before.destroy();
    }
  });
});
