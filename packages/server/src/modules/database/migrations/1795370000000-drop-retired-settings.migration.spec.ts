import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { DropRetiredSettings1795370000000 } from './1795370000000-drop-retired-settings.migration.js';


describe('DropRetiredSettings1795370000000', () => {
  it('should delete the saved values of the retired settings and keep the others', async () => {
    const index = DATABASE_MIGRATIONS.indexOf(DropRetiredSettings1795370000000);
    const dataSource = new DataSource({ type: 'better-sqlite3', database: ':memory:', entities: DATABASE_ENTITIES, migrations: DATABASE_MIGRATIONS.slice(0, index) });
    await dataSource.initialize();
    try {
      await dataSource.runMigrations();
      for (const [key, value] of [['CURSOR_AUTH_TOKEN', '"token"'], ['AGENT_MCP_ENABLED', 'false'], ['CODEX_PATH', '"/opt/codex"'], ['STT_MODEL_PATH', '"/mine/model.bin"'], ['PORT', '4000']]) {
        await dataSource.query('INSERT INTO "setting" ("key", "value", "updated_at") VALUES (?, ?, ?)', [key, value, '2026-01-01T00:00:00.000Z']);
      }

      await new DropRetiredSettings1795370000000().up(dataSource.createQueryRunner());
      await new DropRetiredSettings1795370000000().down();

      expect(await dataSource.query('SELECT "key" FROM "setting"')).toEqual([{ key: 'PORT' }]);
    } finally {
      await dataSource.destroy();
    }
  });
});
