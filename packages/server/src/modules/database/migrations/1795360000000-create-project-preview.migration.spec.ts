import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { CreateProjectPreview1795360000000 } from './1795360000000-create-project-preview.migration.js';


describe('CreateProjectPreview1795360000000', () => {
  it('should replace the commands of project_settings with the preview tables, and bring the old table back on undo', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(CreateProjectPreview1795360000000);
    const before = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: DATABASE_ENTITIES,
      migrations: DATABASE_MIGRATIONS.slice(0, index),
    });
    await before.initialize();
    const tables = async () => (await before.query('SELECT "name" FROM "sqlite_master" WHERE "type" = \'table\' AND "name" LIKE \'project_%\' ORDER BY "name"') as { name: string }[])
      .map(table => table.name);
    try {
      await before.runMigrations();
      await before.query('INSERT INTO "project_settings" ("project", "dev_command") VALUES (?, ?)', ['shop', 'pnpm dev --port {port}']);

      await new CreateProjectPreview1795360000000().up(before.createQueryRunner());
      expect(await tables()).toEqual(['project_preview', 'project_preview_port']);

      await new CreateProjectPreview1795360000000().down(before.createQueryRunner());
      expect(await tables()).toEqual(['project_settings']);
      expect(await before.query('SELECT * FROM "project_settings"')).toEqual([]);
    } finally {
      await before.destroy();
    }
  });
});
