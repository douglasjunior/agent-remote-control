import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { AddArtifactHistoryCodes1795350000000 } from './1795350000000-add-artifact-history-codes.migration.js';


describe('AddArtifactHistoryCodes1795350000000', () => {
  it('should add the summary code and parameters, empty for the events that exist, and remove them on down', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(AddArtifactHistoryCodes1795350000000);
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
        `INSERT INTO "artifact" ("conversation_id", "id", "position", "type", "title", "status", "created_at", "updated_at")
          VALUES ('c1', 'T-1', 0, 'task', 'Task', 'ready', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
      );
      await dataSource.query(
        `INSERT INTO "artifact_history" ("conversation_id", "artifact_id", "position", "event_id", "at", "actor_kind", "kind", "summary")
          VALUES ('c1', 'T-1', 0, 'e1', '2026-01-01T00:00:00.000Z', 'system', 'created', 'Created')`,
      );

      const runner = dataSource.createQueryRunner();
      try {
        const migration = new AddArtifactHistoryCodes1795350000000();
        await migration.up(runner);

        expect(await dataSource.query('SELECT "summary_code", "summary_params" FROM "artifact_history"')).toEqual([{ summary_code: null, summary_params: null }]);

        await migration.down(runner);
        const columns = await dataSource.query('PRAGMA table_info("artifact_history")') as { name: string }[];
        expect(columns.map(column => column.name)).not.toContain('summary_code');
        expect(columns.map(column => column.name)).not.toContain('summary_params');
      } finally {
        await runner.release();
      }
    } finally {
      await dataSource.destroy();
    }
  });
});
