import { afterEach, beforeEach, describe, expect, it } from '@rstest/core';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';


import { NodeSpeechFilesAdapter } from './node-speech-files.adapter.js';


describe('NodeSpeechFilesAdapter', () => {
  let root: string;
  const adapter = new NodeSpeechFilesAdapter();

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'arc-speech-files-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('should create nested folders, move and delete files and folders, and tell what exists', async () => {
    const folder = join(root, 'a', 'b');
    await adapter.ensureDirectory(folder);
    writeFileSync(join(folder, 'file.txt'), 'hello');

    expect(adapter.exists(join(folder, 'file.txt'))).toBe(true);
    await adapter.rename(join(root, 'a'), join(root, 'moved'));
    expect(adapter.exists(join(root, 'a'))).toBe(false);
    expect(readFileSync(join(root, 'moved', 'b', 'file.txt'), 'utf8')).toBe('hello');

    await adapter.remove(join(root, 'moved'));
    await adapter.remove(join(root, 'moved'));
    expect(adapter.exists(join(root, 'moved'))).toBe(false);
  });

  it('should measure a file, and call a missing one empty', async () => {
    writeFileSync(join(root, 'file.bin'), '12345');

    await expect(adapter.size(join(root, 'file.bin'))).resolves.toBe(5);
    await expect(adapter.size(join(root, 'missing.bin'))).resolves.toBe(0);
  });

  it('should compute the SHA-256 of a file', async () => {
    writeFileSync(join(root, 'file.bin'), 'hello');

    await expect(adapter.sha256(join(root, 'file.bin'), new AbortController().signal)).resolves.toBe(
      createHash('sha256').update('hello').digest('hex'),
    );
  });

  it('should stop hashing when the signal aborts', async () => {
    writeFileSync(join(root, 'file.bin'), 'hello');

    await expect(adapter.sha256(join(root, 'file.bin'), AbortSignal.abort())).rejects.toThrow();
  });

  it('should write a file, identify the volume of a path and move the contents of a folder over existing entries', async () => {
    await adapter.writeFile(join(root, 'sample.bin'), new Uint8Array([1, 2, 3]));
    expect(readFileSync(join(root, 'sample.bin'))).toEqual(Buffer.from([1, 2, 3]));
    await expect(adapter.volumeOf(root)).resolves.toMatch(/^\d+$/);

    await adapter.ensureDirectory(join(root, 'from'));
    await adapter.ensureDirectory(join(root, 'to'));
    writeFileSync(join(root, 'from', 'new.txt'), 'new');
    writeFileSync(join(root, 'from', 'same.txt'), 'fresh');
    writeFileSync(join(root, 'to', 'same.txt'), 'stale');
    await adapter.moveContents(join(root, 'from'), join(root, 'to'));

    expect(readFileSync(join(root, 'to', 'same.txt'), 'utf8')).toBe('fresh');
    expect(readFileSync(join(root, 'to', 'new.txt'), 'utf8')).toBe('new');
    expect(adapter.exists(join(root, 'from', 'new.txt'))).toBe(false);
  });

  it('should report the free space of the disk that holds a folder', async () => {
    await expect(adapter.freeBytes(root)).resolves.toBeGreaterThan(0);
  });
});
