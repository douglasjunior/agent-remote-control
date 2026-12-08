import { Logger } from '@nestjs/common';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readSavedSettings } from './saved-settings-file.util.js';


describe('saved settings file', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'saved-settings-'));
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it('should read every saved value as JSON and skip a value that is not', () => {
    const path = join(directory, 'arc.sqlite');
    const database = new Database(path);
    database.exec('CREATE TABLE "setting" ("key" text PRIMARY KEY, "value" text, "updated_at" text)');
    database.prepare('INSERT INTO "setting" VALUES (?, ?, ?)').run('PORT', '4318', 'now');
    database.prepare('INSERT INTO "setting" VALUES (?, ?, ?)').run('HOST', 'not json', 'now');
    database.close();

    expect(readSavedSettings(path)).toEqual({ PORT: 4318 });
  });

  it('should read nothing while the database or its table does not exist', () => {
    const path = join(directory, 'arc.sqlite');
    expect(readSavedSettings(path)).toEqual({});

    new Database(path).close();
    expect(readSavedSettings(path)).toEqual({});
  });

  it('should log a file it cannot read and start without the saved settings', () => {
    const error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const path = join(directory, 'arc.sqlite');
    writeFileSync(path, 'not a database');

    expect(readSavedSettings(path)).toEqual({});
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/^saved_settings_unreadable: .+; starting without the settings saved for a restart$/));
    error.mockRestore();
  });
});
