import type { DataSource } from 'typeorm';

import { SqliteTransactionService } from '../../database/services/sqlite-transaction.service.js';
import { createInMemoryDataSource } from '../../database/testing/in-memory-data-source.js';

import { SqliteProjectSettingsAdapter } from './sqlite-project-settings.adapter.js';


describe('SqliteProjectSettingsAdapter', () => {
  let dataSource: DataSource;
  let store: SqliteProjectSettingsAdapter;

  beforeEach(async () => {
    dataSource = await createInMemoryDataSource();
    store = new SqliteProjectSettingsAdapter(dataSource, new SqliteTransactionService(dataSource));
  });

  afterEach(async () => {
    await dataSource.destroy();
  });

  it('should know no command of an unknown project', async () => {
    await expect(store.get('shop')).resolves.toEqual({ setupCommand: null, devCommand: null, buildCommand: null, outputDir: null, workingDir: null, previewPort: null });
  });

  it('should save the commands and change one without touching the other', async () => {
    await store.save('shop', { setupCommand: 'pnpm install', devCommand: 'pnpm dev -- --port {port}' });
    await store.save('shop', { devCommand: 'pnpm start' });
    await store.save('shop', { setupCommand: null });
    await store.save('blog', { devCommand: 'npm run dev' });

    await expect(store.get('shop')).resolves.toEqual({ setupCommand: null, devCommand: 'pnpm start', buildCommand: null, outputDir: null, workingDir: null, previewPort: null });
    await expect(store.get('blog')).resolves.toEqual({ setupCommand: null, devCommand: 'npm run dev', buildCommand: null, outputDir: null, workingDir: null, previewPort: null });
  });

  it('should tell the listeners which project had its commands saved, not its preview port', async () => {
    const changed: string[] = [];
    const stop = store.onCommandsChange(project => changed.push(project));

    await store.save('shop', { devCommand: 'pnpm dev' });
    await store.save('shop', { previewPort: 5234 });
    await store.save('blog', { setupCommand: null });
    stop();
    await store.save('docs', { devCommand: 'npm run dev' });

    expect(changed).toEqual(['shop', 'blog']);
  });

  it('should start a project with one command only', async () => {
    await store.save('site', { devCommand: 'pnpm dev' });
    await store.save('docs', { setupCommand: 'npm ci' });

    await expect(store.get('site')).resolves.toEqual({ setupCommand: null, devCommand: 'pnpm dev', buildCommand: null, outputDir: null, workingDir: null, previewPort: null });
    await expect(store.get('docs')).resolves.toEqual({ setupCommand: 'npm ci', devCommand: null, buildCommand: null, outputDir: null, workingDir: null, previewPort: null });
  });

  it('should save the build command, output folder, working directory and preview port', async () => {
    await store.save('shop', { devCommand: 'pnpm dev', buildCommand: 'pnpm build', outputDir: 'dist', workingDir: 'apps/web', previewPort: 5234 });
    await store.save('shop', { outputDir: 'build', workingDir: null });

    await expect(store.get('shop')).resolves.toEqual({ setupCommand: null, devCommand: 'pnpm dev', buildCommand: 'pnpm build', outputDir: 'build', workingDir: null, previewPort: 5234 });

    await store.save('shop', { previewPort: null });
    await expect(store.get('shop')).resolves.toMatchObject({ previewPort: null });
  });
});
