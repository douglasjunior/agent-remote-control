import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { readRange, writeRange } from './file-range.mjs';


describe('file ranges', () => {
  let folder: string;
  let file: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'arc-file-range-'));
    file = join(folder, 'file');
    writeFileSync(file, 'abcdefgh');
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('should read the bytes from a position, fewer when the file ends first', async () => {
    expect((await readRange(file, 2, 3)).toString()).toBe('cde');
    expect((await readRange(file, 6, 10)).toString()).toBe('gh');
  });

  it('should overwrite bytes in place', async () => {
    await writeRange(file, 3, Buffer.from('XY'));

    expect(readFileSync(file, 'utf8')).toBe('abcXYfgh');
  });
});
