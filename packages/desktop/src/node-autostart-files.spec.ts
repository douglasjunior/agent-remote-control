import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NodeAutostartFiles } from './node-autostart-files.js';


describe('NodeAutostartFiles', () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'arc-autostart-'));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('should write a file, creating its folder', () => {
    const path = join(folder, '.config', 'autostart', 'arc.desktop');

    new NodeAutostartFiles().write(path, 'entry');

    expect(readFileSync(path, 'utf8')).toBe('entry');
  });

  it('should remove a file, and nothing when it is missing', () => {
    const path = join(folder, 'arc.desktop');
    const files = new NodeAutostartFiles();
    files.write(path, 'entry');

    files.remove(path);
    files.remove(path);

    expect(existsSync(path)).toBe(false);
  });
});
