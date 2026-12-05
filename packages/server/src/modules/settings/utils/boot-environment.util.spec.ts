import { Logger } from '@nestjs/common';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { applySavedRestartSettings, environmentVariable, readSavedSettings } from './boot-environment.util.js';


describe('boot environment', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'boot-environment-'));
  });

  afterEach(() => {
    rs.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  describe('readSavedSettings', () => {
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

  describe('applySavedRestartSettings', () => {
    it('should put the saved restart settings into the environment, remembering the variables they replace', () => {
      rs.stubEnv('PORT', '3000');
      rs.stubEnv('HOST', undefined);
      rs.stubEnv('CODEX_PATH', '/usr/bin/codex');
      rs.stubEnv('QUESTION_TIMEOUT_MS', '1');

      const applied = applySavedRestartSettings({
        PORT: 4318,
        HOST: '127.0.0.1',
        CODEX_PATH: '',
        WEB_ENABLED: 'maybe',
        QUESTION_TIMEOUT_MS: 5,
        DATA_DIR: '/saved',
      });

      expect(applied).toEqual(['PORT', 'HOST', 'CODEX_PATH']);
      expect(process.env.PORT).toBe('4318');
      expect(process.env.HOST).toBe('127.0.0.1');
      expect(process.env.CODEX_PATH).toBeUndefined();
      expect(process.env.QUESTION_TIMEOUT_MS).toBe('1');
      expect(environmentVariable('PORT')).toBe('3000');
      expect(environmentVariable('HOST')).toBeUndefined();
      expect(environmentVariable('CODEX_PATH')).toBe('/usr/bin/codex');
      expect(environmentVariable('QUESTION_TIMEOUT_MS')).toBe('1');
    });

    it('should keep the first value it replaced when applied twice', () => {
      rs.stubEnv('PORT', '3000');
      applySavedRestartSettings({ PORT: 4318 });
      applySavedRestartSettings({ PORT: 4319 });

      expect(process.env.PORT).toBe('4319');
      expect(environmentVariable('PORT')).toBe('3000');
    });

    it('should keep a saved secret out of the environment every child process inherits', () => {
      rs.stubEnv('WEB_ACCESS_TOKEN', undefined);

      expect(applySavedRestartSettings({ WEB_ACCESS_TOKEN: 'y'.repeat(32), CURSOR_AUTH_TOKEN: 'secret' })).toEqual([]);
      expect(process.env.WEB_ACCESS_TOKEN).toBeUndefined();
    });
  });
});
