import { describe, expect, it } from '@rstest/core';

import { StubFileSystem } from './stub-file-system.port.js';


describe('StubFileSystem', () => {
  it('should resolve the binaries it was given and report the others as missing', () => {
    const fs = new StubFileSystem().addBinary('claude');

    expect(fs.isInPath('claude')).toBe(true);
    expect(fs.resolveInPath('claude')).toBe('/usr/bin/claude');
    expect(fs.isInPath('codex')).toBe(false);
    expect(fs.resolveInPath('codex')).toBeNull();
  });

  it('should decide readability from the listed files and then from its predicate', () => {
    const fs = new StubFileSystem();
    fs.readableFiles.add('/listed');
    fs.isReadable = path => path === '/predicate';

    expect(fs.isReadableFile('/listed')).toBe(true);
    expect(fs.isReadableFile('/predicate')).toBe(true);
    expect(fs.isReadableFile('/other')).toBe(false);
  });

  it('should record the paths it reads and return the text it holds', async () => {
    const fs = new StubFileSystem();
    fs.text = 'content';

    await expect(fs.readText('/a')).resolves.toBe('content');
    expect(fs.reads).toEqual(['/a']);
  });

  it('should read the synchronous text and the start of a file it was given', () => {
    const fs = new StubFileSystem();
    fs.texts.set('/shim.cmd', 'text');
    fs.fileStarts.set('/a.exe', Uint8Array.from([0x4d, 0x5a, 0x90]));

    expect(fs.readTextSync('/shim.cmd')).toBe('text');
    expect(fs.readTextSync('/other')).toBeNull();
    expect([...fs.readFileStart('/a.exe', 2)]).toEqual([0x4d, 0x5a]);
    expect(fs.readFileStart('/other', 2)).toHaveLength(0);
  });

  it('should keep the executables and the deleted files it was asked to change', async () => {
    const fs = new StubFileSystem();

    await fs.writeExecutable('/bin/run', '#!/bin/sh');
    await fs.deleteFile('/tmp/old');

    expect(fs.executables.get('/bin/run')).toBe('#!/bin/sh');
    expect(fs.deletedFiles).toEqual(['/tmp/old']);
  });

  it('should join and resolve paths without touching the disk', () => {
    const fs = new StubFileSystem();

    expect(fs.joinPath('a', 'b', 'c')).toBe('a/b/c');
    expect(fs.resolvePath('/x')).toBe('/x');
  });

  it('should report no directories and no JSON or text content it was not given', async () => {
    const fs = new StubFileSystem();

    expect(fs.isReadableDirectory()).toBe(false);
    expect(fs.readDirectoryNames()).toEqual([]);
    await expect(fs.readJson()).resolves.toBeNull();
    await expect(fs.writeJson()).resolves.toBeUndefined();
    await expect(fs.writeText()).resolves.toBeUndefined();
  });

  it('should place the user configuration under the application name', () => {
    expect(new StubFileSystem().resolveUserConfigDir('arc')).toBe('/config/arc');
  });

  it('should return a stop function for a watched directory', () => {
    const stop = new StubFileSystem().watchDirectory();

    expect(() => stop()).not.toThrow();
  });
});
