import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { CreateProjectServiceVariable1795400000000 } from './1795400000000-create-project-service-variable.migration.js';


describe('CreateProjectServiceVariable1795400000000', () => {
  let dataSource: DataSource;

  beforeEach(async () => {
    const index = DATABASE_MIGRATIONS.indexOf(CreateProjectServiceVariable1795400000000);
    dataSource = new DataSource({ type: 'better-sqlite3', database: ':memory:', entities: DATABASE_ENTITIES, migrations: DATABASE_MIGRATIONS.slice(0, index) });
    await dataSource.initialize();
    await dataSource.runMigrations();
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  const tableExists = async (): Promise<boolean> => {
    const rows = await dataSource.query('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?', ['project_service_variable']) as unknown[];
    return rows.length === 1;
  };
  const insert = (service: string, key: string): Promise<unknown> =>
    dataSource.query('INSERT INTO "project_service_variable" ("project", "service", "key", "value") VALUES (?, ?, ?, ?)', ['shop', service, key, 'secret']);

  it('should create the table and refuse a key that differs only by case within a service', async () => {
    expect(await tableExists()).toBe(false);

    await new CreateProjectServiceVariable1795400000000().up(dataSource.createQueryRunner());

    expect(await tableExists()).toBe(true);
    await insert('web', 'Token');
    await expect(insert('web', 'TOKEN')).rejects.toThrow(/UNIQUE|PRIMARY KEY/i);
    await expect(insert('api', 'TOKEN')).resolves.toBeDefined();
  });

  it('should drop the table', async () => {
    const migration = new CreateProjectServiceVariable1795400000000();
    await migration.up(dataSource.createQueryRunner());

    await migration.down(dataSource.createQueryRunner());

    expect(await tableExists()).toBe(false);
  });
});
