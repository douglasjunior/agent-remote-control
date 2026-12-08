import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { JsonPreferencesFile } from './preferences-file.js';


describe('JsonPreferencesFile', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'arc-preferences-'));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('should read nothing when the file does not exist', () => {
    expect(new JsonPreferencesFile(join(folder, 'preferences.json')).read()).toBeUndefined();
  });

  it('should create the folder, write the text and read it back', () => {
    const path = join(folder, 'nested', 'preferences.json');
    const file = new JsonPreferencesFile(path);

    file.write('{"a":1}');

    expect(file.read()).toBe('{"a":1}');
    expect(readFileSync(path, 'utf8')).toBe('{"a":1}');
  });
});
