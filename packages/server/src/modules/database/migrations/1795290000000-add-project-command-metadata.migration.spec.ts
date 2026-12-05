import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { AddProjectCommandMetadata1795290000000 } from './1795290000000-add-project-command-metadata.migration.js';


describe('AddProjectCommandMetadata1795290000000', () => {
  it('should add and remove the working_dir and recorded_by columns', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(AddProjectCommandMetadata1795290000000);
    const dataSource = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: DATABASE_ENTITIES,
      migrations: DATABASE_MIGRATIONS.slice(0, index + 1),
    });
    await dataSource.initialize();
    try {
      await dataSource.runMigrations();
      await dataSource.query('INSERT INTO "project_settings" ("project", "working_dir", "recorded_by") VALUES (?, ?, ?)', ['shop', 'apps/web', 'Git Ops Agent']);
      expect(await dataSource.query('SELECT "working_dir", "recorded_by" FROM "project_settings" WHERE "project" = ?', ['shop']))
        .toEqual([{ working_dir: 'apps/web', recorded_by: 'Git Ops Agent' }]);

      await dataSource.undoLastMigration();
      const columns = await dataSource.query('PRAGMA table_info("project_settings")') as { name: string }[];
      expect(columns.map(column => column.name)).not.toContain('working_dir');
      expect(columns.map(column => column.name)).not.toContain('recorded_by');
    } finally {
      await dataSource.destroy();
    }
  });
});
