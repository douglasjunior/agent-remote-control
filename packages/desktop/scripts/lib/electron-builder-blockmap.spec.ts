import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { appendBlockmap, removeEmbeddedBlockmap } from './electron-builder-blockmap.mjs';


describe('electron-builder embedded block map', () => {
  let folder: string;
  let file: string;
  let original: Buffer;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'arc-blockmap-'));
    file = join(folder, 'ARC-x86_64.AppImage');
    original = randomBytes(100_000);
    writeFileSync(file, original);
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  it('should append the compressed block map and its big-endian length, and describe the whole file', async () => {
    const updateInfo = await appendBlockmap(file);

    const bytes = readFileSync(file);
    const blockMap = bytes.subarray(original.length, bytes.length - 4);
    expect(bytes.subarray(0, original.length)).toEqual(original);
    expect(bytes.readUInt32BE(bytes.length - 4)).toBe(updateInfo.blockMapSize);
    expect(blockMap).toHaveLength(updateInfo.blockMapSize);
    expect(JSON.parse(inflateRawSync(blockMap).toString())).toMatchObject({ files: [{ name: 'file', offset: 0 }] });
    expect(updateInfo.size).toBe(bytes.length);
    expect(updateInfo.sha512).toBe(createHash('sha512').update(bytes).digest('base64'));
  });

  it('should cut the appended block map back to the original bytes', async () => {
    const { blockMapSize } = await appendBlockmap(file);

    await removeEmbeddedBlockmap(file, blockMapSize);

    expect(readFileSync(file)).toEqual(original);
  });

  it('should refuse a length field that does not match, and keep the file', async () => {
    const { blockMapSize } = await appendBlockmap(file);
    const size = statSync(file).size;

    await expect(removeEmbeddedBlockmap(file, blockMapSize + 1)).rejects.toThrow(`does not end with a block map of ${blockMapSize + 1} bytes.`);
    expect(statSync(file).size).toBe(size);
  });

  it('should refuse a file shorter than the block map it would hold', async () => {
    writeFileSync(file, Buffer.from([0, 0, 0, 8]));

    await expect(removeEmbeddedBlockmap(file, 8)).rejects.toThrow('does not end with a block map of 8 bytes.');
  });
});
