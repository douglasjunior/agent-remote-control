import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { DATABASE_ENTITIES, DATABASE_MIGRATIONS } from '../../database/constants/database-schema.constant.js';
import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { createInMemoryDataSource } from '../../database/testing/in-memory-data-source.js';
import type { PreviewService, ProjectPreview } from '../models/project-preview.model.js';
import type { StoredVariable, VariablesContext } from '../ports/project-variables.port.js';
import { previewService } from '../testing/project-preview.fixture.js';

import { SqliteProjectPreviewAdapter } from './sqlite-project-preview.adapter.js';
import { SqliteProjectVariablesAdapter } from './sqlite-project-variables.adapter.js';


const service = (name: string): PreviewService => previewService({ name, command: 'run' });
const PREVIEW: ProjectPreview = { setup: [], services: [service('web'), service('api')] };
const row = (serviceName: string, key: string, value: string): StoredVariable => ({ service: serviceName, key, value });

describe('SqliteProjectVariablesAdapter', () => {
  let dataSource: DataSource;
  let variables: SqliteProjectVariablesAdapter;
  let previews: SqliteProjectPreviewAdapter;

  beforeEach(async () => {
    dataSource = await createInMemoryDataSource();
    const transactions = new SqliteTransactionService(dataSource);
    variables = new SqliteProjectVariablesAdapter(transactions);
    previews = new SqliteProjectPreviewAdapter(dataSource, transactions);
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  const replace = (project: string, services: string[], rows: StoredVariable[]): Promise<void> =>
    variables.update(project, () => ({ change: { services, rows }, result: undefined }));

  it('should know no variable of an unknown project', async () => {
    await expect(variables.all('shop')).resolves.toEqual([]);
  });

  it('should list the variables by service then key ignoring case, keeping the first spelling of a key', async () => {
    await replace('shop', ['web', 'api'], [row('web', 'beta', '1'), row('web', 'Alpha', '2'), row('api', 'zeta', '3')]);
    await replace('blog', ['web'], [row('web', 'other', '4')]);

    await expect(variables.all('shop')).resolves.toEqual([row('api', 'zeta', '3'), row('web', 'Alpha', '2'), row('web', 'beta', '1')]);
  });

  it('should hand the decision the recorded preview and the stored rows', async () => {
    await previews.save('shop', PREVIEW);
    await replace('shop', ['web'], [row('web', 'A', '1')]);
    const seen: VariablesContext[] = [];

    await expect(variables.update('shop', (context) => {
      seen.push(context);
      return { result: 'read' };
    })).resolves.toBe('read');

    expect(seen).toEqual([{ preview: PREVIEW, stored: [row('web', 'A', '1')] }]);
  });

  it('should hand a read the recorded preview and the stored rows, return what it returns and notify nothing', async () => {
    await previews.save('shop', PREVIEW);
    await replace('shop', ['web'], [row('web', 'A', '1')]);
    await dataSource.query('INSERT INTO "project_preview" ("project", "preview") VALUES (?, ?)', ['broken', '{']);
    const heard: string[] = [];
    variables.onChange(project => heard.push(project));

    await expect(variables.read('shop', context => context)).resolves.toEqual({ preview: PREVIEW, stored: [row('web', 'A', '1')] });
    await expect(variables.read('none', context => context)).resolves.toEqual({ preview: null, stored: [] });
    await expect(variables.read('broken', context => context.preview)).resolves.toBeNull();

    await expect(variables.all('shop')).resolves.toEqual([row('web', 'A', '1')]);
    expect(heard).toEqual([]);
  });

  it('should hand the decision no preview when none is recorded or the recorded one does not read', async () => {
    await dataSource.query('INSERT INTO "project_preview" ("project", "preview") VALUES (?, ?)', ['broken', '{']);
    const seen: (VariablesContext['preview'])[] = [];

    await variables.update('none', (context) => {
      seen.push(context.preview);
      return { result: undefined };
    });
    await variables.update('broken', (context) => {
      seen.push(context.preview);
      return { result: undefined };
    });

    expect(seen).toEqual([null, null]);
  });

  it('should replace only the rows of the named services and leave the rest untouched', async () => {
    await replace('shop', ['web', 'api', 'hidden'], [row('web', 'A', '1'), row('web', 'B', '2'), row('api', 'C', '3'), row('hidden', 'D', '4')]);

    await replace('shop', ['web', 'api'], [row('web', 'A', 'new')]);

    await expect(variables.all('shop')).resolves.toEqual([row('hidden', 'D', '4'), row('web', 'A', 'new')]);
  });

  it('should write and notify nothing for a decision without a change', async () => {
    const heard: string[] = [];
    variables.onChange(project => heard.push(project));
    await replace('shop', ['web'], [row('web', 'A', '1')]);
    heard.length = 0;

    await expect(variables.update('shop', () => ({ result: 'kept' }))).resolves.toBe('kept');

    await expect(variables.all('shop')).resolves.toEqual([row('web', 'A', '1')]);
    expect(heard).toEqual([]);
  });

  it('should accept a change that names no service', async () => {
    await replace('shop', ['web'], [row('web', 'A', '1')]);

    await replace('shop', [], []);

    await expect(variables.all('shop')).resolves.toEqual([row('web', 'A', '1')]);
  });

  it('should roll everything back when the decision throws or a row is refused', async () => {
    await replace('shop', ['web'], [row('web', 'A', '1')]);

    await expect(variables.update('shop', () => {
      throw new Error('refused');
    })).rejects.toThrow('refused');
    await expect(replace('shop', ['web'], [row('web', 'B', '2'), row('web', 'b', '3')])).rejects.toThrow();

    await expect(variables.all('shop')).resolves.toEqual([row('web', 'A', '1')]);
  });

  it('should tell the listeners the project and never a value, until they stop listening', async () => {
    const heard: unknown[][] = [];
    const stop = variables.onChange((...args) => heard.push(args));

    await replace('shop', ['web'], [row('web', 'A', 'secret')]);
    stop();
    await replace('blog', ['web'], [row('web', 'A', 'secret')]);

    expect(heard).toEqual([['shop']]);
  });

  it('should keep every variable when a recorded preview drops services', async () => {
    await previews.save('shop', PREVIEW);
    await replace('shop', ['web', 'api'], [row('web', 'A', '1'), row('api', 'B', '2')]);

    await previews.save('shop', { setup: [], services: [service('web')] });

    await expect(variables.all('shop')).resolves.toEqual([row('api', 'B', '2'), row('web', 'A', '1')]);
  });

  it('should keep the values in a table that holds the project, service, key and value', async () => {
    await replace('shop', ['web'], [row('web', 'TOKEN', 'secret')]);

    await expect(dataSource.query('SELECT "project", "service", "key", "value" FROM "project_service_variable"')).resolves.toEqual([{ project: 'shop', service: 'web', key: 'TOKEN', value: 'secret' }]);
  });

  it('should keep a variable across closing and opening the database file', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'project-variables-'));
    const open = (): Promise<DataSource> => new DataSource({
      type: 'better-sqlite3', database: join(directory, 'arc.sqlite'), entities: DATABASE_ENTITIES, migrations: DATABASE_MIGRATIONS, migrationsRun: true,
    }).initialize();
    try {
      const first = await open();
      await new SqliteProjectVariablesAdapter(new SqliteTransactionService(first)).update('shop', () => ({
        change: { services: ['web'], rows: [row('web', 'TOKEN', 'secret')] }, result: undefined,
      }));
      await first.destroy();

      const second = await open();
      try {
        await expect(new SqliteProjectVariablesAdapter(new SqliteTransactionService(second)).all('shop')).resolves.toEqual([row('web', 'TOKEN', 'secret')]);
      } finally {
        await second.destroy();
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
