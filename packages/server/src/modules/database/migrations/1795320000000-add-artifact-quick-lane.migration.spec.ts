import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { AddArtifactQuickLane1795320000000 } from './1795320000000-add-artifact-quick-lane.migration.js';


describe('AddArtifactQuickLane1795320000000', () => {
  it('should add lane and quick_commits with defaults while keeping child rows, and remove them on down', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(AddArtifactQuickLane1795320000000);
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
        'INSERT INTO "artifact" ("conversation_id", "id", "position", "type", "title", "status", "created_at", "updated_at") VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        ['c1', 'T-1', 0, 'task', 'Existing task', 'ready', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'],
      );
      await dataSource.query(
        'INSERT INTO "artifact_section" ("conversation_id", "artifact_id", "section", "content") VALUES (?, ?, ?, ?)',
        ['c1', 'T-1', 'overview', 'Keep me'],
      );

      const runner = dataSource.createQueryRunner();
      try {
        const migration = new AddArtifactQuickLane1795320000000();
        await migration.up(runner);

        expect(await dataSource.query('SELECT "lane", "quick_claim_base_head", "quick_commits" FROM "artifact" WHERE "id" = ?', ['T-1']))
          .toEqual([{ lane: 'full', quick_claim_base_head: null, quick_commits: '[]' }]);
        expect(await dataSource.query('SELECT "content" FROM "artifact_section" WHERE "artifact_id" = ?', ['T-1']))
          .toEqual([{ content: 'Keep me' }]);

        const indexes = await dataSource.query('PRAGMA index_list("artifact")') as { name: string; unique: number }[];
        expect(indexes).toContainEqual(expect.objectContaining({ name: 'UQ_artifact_quick_claim_project', unique: 1 }));

        await migration.down(runner);
        const columns = await dataSource.query('PRAGMA table_info("artifact")') as { name: string }[];
        expect(columns.map(column => column.name)).not.toContain('lane');
        expect(columns.map(column => column.name)).not.toContain('quick_claim_base_head');
        expect(columns.map(column => column.name)).not.toContain('quick_commits');
        const indexesAfter = await dataSource.query('PRAGMA index_list("artifact")') as { name: string }[];
        expect(indexesAfter.map(item => item.name)).not.toContain('UQ_artifact_quick_claim_project');
      } finally {
        await runner.release();
      }
    } finally {
      await dataSource.destroy();
    }
  });
});
