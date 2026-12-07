import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { createTestingModule } from '../../../test/testing-module.js';

import { DATABASE_MIGRATIONS } from './constants/database-schema.constant.js';
import { DatabaseModule } from './database.module.js';
import { SqliteTransactionService } from './services/sqlite-transaction.service.js';
import { createInMemoryDataSource } from './testing/in-memory-data-source.js';


describe('DatabaseModule', () => {
  let dataDir: string;

  beforeEach(() => {
    dataDir = mkdtempSync(join(tmpdir(), 'database-module-'));
    rs.stubEnv('DATA_DIR', dataDir);
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rmSync(dataDir, { recursive: true, force: true });
  });

  it('should open DATA_DIR/arc.sqlite in WAL mode with every migration run', async () => {
    const module = await createTestingModule({ imports: [DatabaseModule] }).compile();
    const dataSource = module.get(DataSource);

    expect(existsSync(join(dataDir, 'arc.sqlite'))).toBe(true);
    expect(await dataSource.query('PRAGMA journal_mode')).toEqual([{ journal_mode: 'wal' }]);
    expect(await dataSource.query('SELECT "name" FROM "migrations" ORDER BY "id"')).toEqual(DATABASE_MIGRATIONS.map(migration => ({ name: migration.name })));
    expect(module.get(SqliteTransactionService).run(statements => statements.get('PRAGMA journal_mode'))).toEqual({ journal_mode: 'wal' });
    await module.close();
  });

  it('should create with its migrations the schema the entities describe', async () => {
    const dataSource = await createInMemoryDataSource();

    const pending = await dataSource.driver.createSchemaBuilder().log();

    expect(pending.upQueries).toEqual([]);
    await dataSource.destroy();
  });

  it('should revert every migration down to an empty database', async () => {
    const dataSource = await createInMemoryDataSource();

    for (const _migration of DATABASE_MIGRATIONS) {
      await dataSource.undoLastMigration();
    }

    expect(await dataSource.query('SELECT "name" FROM "sqlite_master" WHERE "type" = \'table\' AND "name" NOT IN (\'migrations\', \'sqlite_sequence\')')).toEqual([]);
    await dataSource.destroy();
  });
});
