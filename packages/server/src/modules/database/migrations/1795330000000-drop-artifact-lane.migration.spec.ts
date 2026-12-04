import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { DropArtifactLane1795330000000 } from './1795330000000-drop-artifact-lane.migration.js';


describe('DropArtifactLane1795330000000', () => {
  it('should drop the lane column while keeping quick_claim_base_head, quick_commits and the unique index, and restore lane on down', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(DropArtifactLane1795330000000);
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
        'INSERT INTO "artifact" ("conversation_id", "id", "position", "type", "title", "status", "lane", "quick_claim_base_head", "quick_commits", "created_at", "updated_at") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ['c1', 'T-1', 0, 'task', 'Task', 'ready', 'quick', 'base1', '["abc"]', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'],
      );

      const runner = dataSource.createQueryRunner();
      try {
        const migration = new DropArtifactLane1795330000000();
        await migration.up(runner);

        const columns = await dataSource.query('PRAGMA table_info("artifact")') as { name: string }[];
        expect(columns.map(column => column.name)).not.toContain('lane');
        expect(await dataSource.query('SELECT "quick_claim_base_head", "quick_commits" FROM "artifact" WHERE "id" = ?', ['T-1']))
          .toEqual([{ quick_claim_base_head: 'base1', quick_commits: '["abc"]' }]);
        const indexes = await dataSource.query('PRAGMA index_list("artifact")') as { name: string }[];
        expect(indexes.map(item => item.name)).toContain('UQ_artifact_quick_claim_project');

        await migration.down(runner);
        const restored = await dataSource.query('PRAGMA table_info("artifact")') as { name: string }[];
        expect(restored.map(column => column.name)).toContain('lane');
      } finally {
        await runner.release();
      }
    } finally {
      await dataSource.destroy();
    }
  });
});
