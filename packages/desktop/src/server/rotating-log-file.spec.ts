import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

  it('should make its folder again when something removed it', () => {
    const path = join(folder, 'logs', 'desktop.log');
    const file = new RotatingLogFile(path);
    rmSync(join(folder, 'logs'), { recursive: true });

    file.append('after\n');

    expect(readFileSync(path, 'utf8')).toBe('after\n');
  });

  it('should rotate itself before a write that would pass its limit', () => {
    const path = join(folder, 'desktop.log');
    const file = new RotatingLogFile(path, 10);

    file.append('123456\n');
    file.append('abcdef\n');

    expect(readFileSync(`${path}.1`, 'utf8')).toBe('123456\n');
    expect(readFileSync(path, 'utf8')).toBe('abcdef\n');
  });

  it('should not throw when the file cannot be written', () => {
    const file = new RotatingLogFile(join(folder, 'blocked', 'x.log'));
    rmSync(join(folder, 'blocked'), { recursive: true });
    writeFileSync(join(folder, 'blocked'), 'a file, not a folder');

    expect(() => file.append('lost\n')).not.toThrow();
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
