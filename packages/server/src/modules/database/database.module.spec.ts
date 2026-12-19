import { chmodSync, existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { createTestingModule } from '../../../test/testing-module.js';
import { IFileSystemPort } from '../storage/ports/file-system.port.js';
import { StubFileSystem } from '../storage/testing/stub-file-system.port.js';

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

  describe.skipIf(process.platform === 'win32')('owner-only permissions', () => {
    const modeOf = (path: string) => statSync(path).mode & 0o777;

    it('should tighten the data folder and the existing database files before opening the database', async () => {
      const files = ['arc.sqlite', 'arc.sqlite-wal', 'arc.sqlite-shm'].map(name => join(dataDir, name));
      for (const file of files) {
        writeFileSync(file, '');
        chmodSync(file, 0o644);
      }
      chmodSync(dataDir, 0o755);

      const module = await createTestingModule({ imports: [DatabaseModule] }).compile();

      expect(modeOf(dataDir)).toBe(0o700);
      expect(modeOf(files[0])).toBe(0o600);
      expect(modeOf(files[1])).toBe(0o600);
      expect(modeOf(files[2])).toBe(0o600);
      await module.close();
    });

    it('should create the folder and the database private when DATA_DIR is empty', async () => {
      const fresh = join(dataDir, 'fresh');
      rs.stubEnv('DATA_DIR', fresh);

      const module = await createTestingModule({ imports: [DatabaseModule] }).compile();
      await module.get(DataSource).query('CREATE TABLE "probe" ("id" integer)');
      await module.get(DataSource).query('INSERT INTO "probe" ("id") VALUES (1)');

      expect(modeOf(fresh)).toBe(0o700);
      for (const name of ['arc.sqlite', 'arc.sqlite-wal', 'arc.sqlite-shm']) {
        expect(modeOf(join(fresh, name))).toBe(0o600);
      }
      await module.close();
    });
  });

  it('should ask the file system to restrict the data folder and the database files in order', async () => {
    const fileSystem = new StubFileSystem();

    const module = await createTestingModule({ imports: [DatabaseModule] })
      .overrideProvider(IFileSystemPort)
      .useValue(fileSystem)
      .compile();

    const database = join(dataDir, 'arc.sqlite');
    expect(fileSystem.restricted).toEqual([
      [
        { path: dataDir, kind: 'directory', create: true },
        { path: database, kind: 'file', create: true },
        { path: `${database}-wal`, kind: 'file', create: false },
        { path: `${database}-shm`, kind: 'file', create: false },
      ],
    ]);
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
