import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NodeFolderFileSystem } from './node-folder-file-system.js';


describe('NodeFolderFileSystem', () => {
  let folder: string;
  const fileSystem = new NodeFolderFileSystem();

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'arc-folders-'));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('should create a missing folder with its parents and find it writable', async () => {
    const target = join(folder, 'a', 'b');

    await fileSystem.ensure(target);

    expect(await fileSystem.isDirectory(target)).toBe(true);
    await expect(fileSystem.assertWritable(target)).resolves.toBeUndefined();
  });

  it('should reject a folder that does not exist', async () => {
    await expect(fileSystem.assertWritable(join(folder, 'missing'))).rejects.toThrow();
  });

  it('should tell a file or a missing path from a directory', async () => {
    const file = join(folder, 'file.txt');
    writeFileSync(file, '');

    expect(await fileSystem.isDirectory(file)).toBe(false);
    expect(await fileSystem.isDirectory(join(folder, 'missing'))).toBe(false);
  });
});
