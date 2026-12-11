import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { AddPreviewPrepareCommand1795380000000 } from './1795380000000-add-preview-prepare-command.migration.js';


describe('AddPreviewPrepareCommand1795380000000', () => {
  it('should give every stored service no prepare command and leave a preview that does not read alone', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(AddPreviewPrepareCommand1795380000000);
    const dataSource = new DataSource({ type: 'better-sqlite3', database: ':memory:', entities: DATABASE_ENTITIES, migrations: DATABASE_MIGRATIONS.slice(0, index) });
    await dataSource.initialize();
    try {
      await dataSource.runMigrations();
      const stored = { setup: [], services: [{ name: 'web', command: 'vite --port {port}' }, 'odd'] };
      for (const [project, preview] of [['shop', JSON.stringify(stored)], ['broken', '{'], ['empty', '{}'], ['scalar', '3']]) {
        await dataSource.query('INSERT INTO "project_preview" ("project", "preview") VALUES (?, ?)', [project, preview]);
      }

      await new AddPreviewPrepareCommand1795380000000().up(dataSource.createQueryRunner());
      await new AddPreviewPrepareCommand1795380000000().down();

      const rows = await dataSource.query('SELECT "project", "preview" FROM "project_preview" ORDER BY "project"') as { project: string; preview: string }[];
      expect(rows).toEqual([
        { project: 'broken', preview: '{' },
        { project: 'empty', preview: '{}' },
        { project: 'scalar', preview: '3' },
        { project: 'shop', preview: JSON.stringify({ setup: [], services: [{ prepareCommand: null, name: 'web', command: 'vite --port {port}' }, 'odd'] }) },
      ]);
    } finally {
      await dataSource.destroy();
    }
  });
});
