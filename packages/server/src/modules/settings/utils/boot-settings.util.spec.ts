import Database from 'better-sqlite3';
import { join } from 'node:path';

import { useTemporaryDataDir } from '../../../../test/temporary-data-dir.js';

import { loadBootSettings } from './boot-settings.util.js';


describe('loadBootSettings', () => {
  useTemporaryDataDir();

  afterEach(() => {
    rs.unstubAllEnvs();
  });

  it('should resolve the saved values over the environment, and keep them as the values the server started with', () => {
    const database = new Database(join(process.env.DATA_DIR!, 'arc.sqlite'));
    database.exec('CREATE TABLE "setting" ("key" text PRIMARY KEY, "value" text, "updated_at" text)');
    database.prepare('INSERT INTO "setting" VALUES (?, ?, ?)').run('PORT', '4318', 'now');
    database.close();
    rs.stubEnv('PORT', '3000');
    rs.stubEnv('HOST', '127.0.0.1');

    const settings = loadBootSettings();
    settings.replaceSaved({ PORT: 5000 });

    expect(settings.started('PORT')).toBe(4318);
    expect(settings.get('PORT')).toBe(5000);
    expect(settings.resolve('HOST')).toEqual({ value: '127.0.0.1', source: 'env' });
  });

  it('should start from the environment and the defaults before any database exists', () => {
    expect(loadBootSettings().resolve('PORT')).toEqual({ value: 3000, source: 'default' });
  });
});
