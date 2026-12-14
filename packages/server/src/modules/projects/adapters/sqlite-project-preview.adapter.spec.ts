import type { DataSource } from 'typeorm';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { createInMemoryDataSource } from '../../database/testing/in-memory-data-source.js';
import type { PreviewService, ProjectPreview } from '../models/project-preview.model.js';

import { SqliteProjectPreviewAdapter } from './sqlite-project-preview.adapter.js';


const service = (name: string, overrides: Partial<PreviewService> = {}): PreviewService => ({
  name,
  command: `pnpm --filter ${name} dev --port {port}`,
  directory: null,
  web: true,
  dependsOn: [],
  cleanupCommand: null,
  prepareCommand: null,
  buildCommand: null,
  outputDir: null,
  ...overrides,
});

const PREVIEW: ProjectPreview = {
  setup: [{ name: 'install', command: 'pnpm install', directory: null }],
  services: [service('api', { web: false }), service('app', { dependsOn: ['api'] }), service('admin', { dependsOn: ['api'] })],
};

describe('SqliteProjectPreviewAdapter', () => {
  let dataSource: DataSource;
  let store: SqliteProjectPreviewAdapter;

  beforeEach(async () => {
    dataSource = await createInMemoryDataSource();
    store = new SqliteProjectPreviewAdapter(dataSource, new SqliteTransactionService(dataSource));
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  it('should know no preview of an unknown project', async () => {
    await expect(store.get('shop')).resolves.toBeNull();
    await expect(store.ports('shop')).resolves.toEqual(new Map());
  });

  it('should save a preview whole and replace it on the next save', async () => {
    await store.save('shop', PREVIEW);
    await expect(store.get('shop')).resolves.toEqual(PREVIEW);

    const replaced: ProjectPreview = { setup: [], services: [service('web')] };
    await store.save('shop', replaced);

    await expect(store.get('shop')).resolves.toEqual(replaced);
  });

  it('should keep the port of each service and forget those of the services a save drops', async () => {
    await store.save('shop', PREVIEW);
    await store.savePort('shop', 'api', 4100);
    await store.savePort('shop', 'app', 4200);
    await store.savePort('shop', 'app', 4300);
    await store.savePort('blog', 'app', 4400);

    await expect(store.ports('shop')).resolves.toEqual(new Map([['api', 4100], ['app', 4300]]));

    await store.save('shop', { setup: [], services: [service('app')] });

    await expect(store.ports('shop')).resolves.toEqual(new Map([['app', 4300]]));
    await expect(store.ports('blog')).resolves.toEqual(new Map([['app', 4400]]));
  });

  it('should tell the listeners which project had its preview saved, and not a port', async () => {
    const changed: string[] = [];
    const stop = store.onChange(project => changed.push(project));

    await store.save('shop', PREVIEW);
    await store.savePort('shop', 'api', 4100);
    stop();
    await store.save('blog', PREVIEW);

    expect(changed).toEqual(['shop']);
  });

  it('should count a stored preview that no longer reads as one as none', async () => {
    await dataSource.query('INSERT INTO "project_preview" ("project", "preview") VALUES (?, ?)', ['shop', JSON.stringify({ devCommand: 'pnpm dev' })]);

    await expect(store.get('shop')).resolves.toBeNull();
  });

  it('should read a stored preview without the fields outside the schema', async () => {
    const stored = { ...PREVIEW, services: PREVIEW.services.map(entry => ({ ...entry, readyPort: 5432 })) };
    await dataSource.query('INSERT INTO "project_preview" ("project", "preview") VALUES (?, ?)', ['shop', JSON.stringify(stored)]);

    await expect(store.get('shop')).resolves.toEqual(PREVIEW);
  });

  it('should save what a decision on the stored preview saves and answer its result, telling nobody when it saves nothing', async () => {
    const heard: string[] = [];
    store.onChange(project => heard.push(project));
    await store.save('shop', PREVIEW);
    const seen: (ProjectPreview | null)[] = [];

    await expect(store.update('shop', (current) => {
      seen.push(current);
      return { result: 'kept' };
    })).resolves.toBe('kept');
    const next = { ...PREVIEW, setup: [] };
    await expect(store.update('shop', () => ({ save: next, result: 'saved' }))).resolves.toBe('saved');
    await expect(store.update('blog', (current) => {
      seen.push(current);
      return { result: 'none' };
    })).resolves.toBe('none');

    expect(seen).toEqual([PREVIEW, null]);
    expect(await store.get('shop')).toEqual(next);
    expect(heard).toEqual(['shop', 'shop']);
  });

  it('should count a stored preview that is not JSON as none', async () => {
    await dataSource.query('INSERT INTO "project_preview" ("project", "preview") VALUES (?, ?)', ['shop', '{"setup": [']);

    await expect(store.get('shop')).resolves.toBeNull();
  });
});
