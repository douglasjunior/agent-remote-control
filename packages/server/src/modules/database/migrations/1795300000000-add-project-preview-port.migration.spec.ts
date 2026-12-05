import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { AddProjectPreviewPort1795300000000 } from './1795300000000-add-project-preview-port.migration.js';


describe('AddProjectPreviewPort1795300000000', () => {
  it('should add and remove the preview_port column', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(AddProjectPreviewPort1795300000000);
    const dataSource = new DataSource({
      type: 'better-sqlite3',
      database: ':memory:',
      entities: DATABASE_ENTITIES,
      migrations: DATABASE_MIGRATIONS.slice(0, index + 1),
    });
    await dataSource.initialize();
    try {
      await dataSource.runMigrations();
      await dataSource.query('INSERT INTO "project_settings" ("project", "preview_port") VALUES (?, ?)', ['shop', 5234]);
      expect(await dataSource.query('SELECT "preview_port" FROM "project_settings" WHERE "project" = ?', ['shop']))
        .toEqual([{ preview_port: 5234 }]);

      await dataSource.undoLastMigration();
      const columns = await dataSource.query('PRAGMA table_info("project_settings")') as { name: string }[];
      expect(columns.map(column => column.name)).not.toContain('preview_port');
    } finally {
      await dataSource.destroy();
    }
  });
});
