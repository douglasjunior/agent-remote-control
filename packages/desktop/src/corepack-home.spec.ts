import { join } from 'node:path';

import { ICorepackHomeFileSystem, prepareCorepackHome } from './corepack-home.js';


function createFiles(existing: string[]) {
  const copies: string[][] = [];
  const files: ICorepackHomeFileSystem = {
    exists: path => existing.includes(path),
    copyDirectory: (from, to) => copies.push([from, to]),
  };
  return { files, copies };
}

describe('prepareCorepackHome', () => {
  const shipped = join('/app/toolchain', 'corepack');
  const home = join('/data', 'corepack');

  it('should copy the shipped cache on the first launch', () => {
    const { files, copies } = createFiles([shipped]);

    expect(prepareCorepackHome('/app/toolchain', '/data', files)).toBe(home);
    expect(copies).toEqual([[shipped, home]]);
  });

  it('should keep the cache that is already there', () => {
    const { files, copies } = createFiles([shipped, home]);

    expect(prepareCorepackHome('/app/toolchain', '/data', files)).toBe(home);
    expect(copies).toEqual([]);
  });

  it('should copy nothing when the toolchain has no cache', () => {
    const { files, copies } = createFiles([]);

    expect(prepareCorepackHome('/app/toolchain', '/data', files)).toBe(home);
    expect(copies).toEqual([]);
  });
});
