// The block map electron-builder appends to an AppImage, through its internal module: electron-builder exports no API for
// it. The module is loaded from the app-builder-lib that electron-builder itself runs, and the spec checks the layout
// below against it, so an electron-builder update that changes either fails the tests instead of shipping an AppImage
// whose feed is wrong.
import { open } from 'node:fs/promises';
import { createRequire } from 'node:module';


const BLOCKMAP_MODULE = 'app-builder-lib/out/targets/differentialUpdateInfoBuilder.js';
// The appended block map is the compressed map followed by its length, a 32-bit big-endian integer.
const LENGTH_FIELD_SIZE = 4;

const requireFromElectronBuilder = createRequire(createRequire(import.meta.url).resolve('electron-builder/package.json'));
const { appendBlockmap: builderAppendBlockmap } = requireFromElectronBuilder(BLOCKMAP_MODULE);

/**
 * Appends a block map of the whole file to its end, the way electron-builder does for an AppImage, and returns the
 * file's update information: its size and SHA-512 with the block map, and the block map's size.
 *
 * @param {string} file
 * @returns {Promise<{ size: number, sha512: string, blockMapSize: number }>}
 */
export function appendBlockmap(file) {
  return builderAppendBlockmap(file);
}

/**
 * Cuts the block map appended to the end of the file, after checking that its length field holds `blockMapSize`.
 *
 * @param {string} file
 * @param {number} blockMapSize
 */
export async function removeEmbeddedBlockmap(file, blockMapSize) {
  const handle = await open(file, 'r+');
  try {
    const { size } = await handle.stat();
    const field = Buffer.alloc(LENGTH_FIELD_SIZE);
    await handle.read(field, 0, LENGTH_FIELD_SIZE, Math.max(0, size - LENGTH_FIELD_SIZE));
    if (size < blockMapSize + LENGTH_FIELD_SIZE || field.readUInt32BE(0) !== blockMapSize) {
      throw new Error(`${file} does not end with a block map of ${blockMapSize} bytes.`);
    }
    await handle.truncate(size - blockMapSize - LENGTH_FIELD_SIZE);
  } finally {
    await handle.close();
  }
}
