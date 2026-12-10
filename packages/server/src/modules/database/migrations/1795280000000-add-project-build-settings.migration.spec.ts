import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../constants/database-schema.constant.js';

import { AddProjectBuildSettings1795280000000 } from './1795280000000-add-project-build-settings.migration.js';


describe('AddProjectBuildSettings1795280000000', () => {
  let dataSource: DataSource;
  const migration = new AddProjectBuildSettings1795280000000();
  const columns = async () => (await dataSource.query('PRAGMA table_info("project_settings")') as { name: string }[]).map(column => column.name);

  beforeEach(async () => {
    const earlier = DATABASE_MIGRATIONS.slice(0, DATABASE_MIGRATIONS.indexOf(AddProjectBuildSettings1795280000000));
    dataSource = await new DataSource({ type: 'better-sqlite3', database: ':memory:', entities: DATABASE_ENTITIES, migrations: earlier, migrationsRun: true }).initialize();
    await dataSource.query('INSERT INTO "project_settings" ("project", "setup_command", "dev_command") VALUES (\'shop\', \'pnpm install\', \'pnpm dev\')');
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  it('should add nullable columns that leave the stored projects without a build', async () => {
    const queryRunner = dataSource.createQueryRunner();

    await migration.up(queryRunner);

    expect(await columns()).toEqual(expect.arrayContaining(['build_command', 'output_dir']));
    expect(await dataSource.query('SELECT "dev_command", "build_command", "output_dir" FROM "project_settings"')).toEqual([{ dev_command: 'pnpm dev', build_command: null, output_dir: null }]);
    await queryRunner.release();
  });

  it('should drop the columns again and keep the stored projects', async () => {
    const queryRunner = dataSource.createQueryRunner();
    await migration.up(queryRunner);

    await migration.down(queryRunner);

    expect(await columns()).not.toContain('build_command');
    expect(await dataSource.query('SELECT "dev_command" FROM "project_settings"')).toEqual([{ dev_command: 'pnpm dev' }]);
    await queryRunner.release();
  });
});
