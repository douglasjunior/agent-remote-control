import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { RotatingLogFile } from './rotating-log-file.js';


describe('RotatingLogFile', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'arc-log-'));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('should create the folder and append to the file', () => {
    const path = join(folder, 'logs', 'server-output.log');
    const file = new RotatingLogFile(path);
    expect(file.size()).toBe(0);

    file.append('one\n');
    file.append('two\n');

    expect(readFileSync(path, 'utf8')).toBe('one\ntwo\n');
    expect(file.size()).toBe(8);
  });

  it('should move the file aside on rotate and start a new one', () => {
    const path = join(folder, 'server-output.log');
    const file = new RotatingLogFile(path);
    file.append('old\n');

    file.rotate();
    file.append('new\n');

    expect(readFileSync(`${path}.1`, 'utf8')).toBe('old\n');
    expect(readFileSync(path, 'utf8')).toBe('new\n');
    file.rotate();
    expect(readFileSync(`${path}.1`, 'utf8')).toBe('new\n');
    expect(existsSync(path)).toBe(false);
  });
});
