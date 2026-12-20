import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { CreatePreviewChoice1795410000000 } from './1795410000000-create-preview-choice.migration.js';


describe('CreatePreviewChoice1795410000000', () => {
  let dataSource: DataSource;

  beforeEach(async () => {
    const index = DATABASE_MIGRATIONS.indexOf(CreatePreviewChoice1795410000000);
    dataSource = new DataSource({ type: 'better-sqlite3', database: ':memory:', entities: DATABASE_ENTITIES, migrations: DATABASE_MIGRATIONS.slice(0, index) });
    await dataSource.initialize();
    await dataSource.runMigrations();
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  const tableExists = async (): Promise<boolean> => {
    const rows = await dataSource.query('SELECT name FROM sqlite_master WHERE type = \'table\' AND name = ?', ['preview_choice']) as unknown[];
    return rows.length === 1;
  };
  const insert = (conversationId: string, project: string): Promise<unknown> =>
    dataSource.query('INSERT INTO "preview_choice" ("conversation_id", "project", "service") VALUES (?, ?, ?)', [conversationId, project, 'site']);

  it('should create the table with one choice per conversation and project, for any conversation id', async () => {
    expect(await tableExists()).toBe(false);

    await new CreatePreviewChoice1795410000000().up(dataSource.createQueryRunner());

    expect(await tableExists()).toBe(true);
    await insert('web-1', 'shop');
    await expect(insert('web-1', 'shop')).rejects.toThrow(/UNIQUE|PRIMARY KEY/i);
    await expect(insert('web-1', 'blog')).resolves.toBeDefined();
    await expect(insert('discord-9', 'shop')).resolves.toBeDefined();
  });

  it('should drop the table', async () => {
    const migration = new CreatePreviewChoice1795410000000();
    await migration.up(dataSource.createQueryRunner());

    await migration.down(dataSource.createQueryRunner());

    expect(await tableExists()).toBe(false);
  });
});
