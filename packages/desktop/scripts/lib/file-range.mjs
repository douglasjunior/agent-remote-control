import { open } from 'node:fs/promises';


/**
 * The bytes of a file from `position` on, `length` of them at most: fewer when the file ends first.
 *
 * @param {string} path
 * @param {number} position
 * @param {number} length
 * @returns {Promise<Buffer>}
 */
export async function readRange(path, position, length) {
  const handle = await open(path, 'r');
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(length), 0, length, position);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * Overwrites the bytes of a file from `position` on, in place.
 *
 * @param {string} path
 * @param {number} position
 * @param {Uint8Array} bytes
 */
export async function writeRange(path, position, bytes) {
  const handle = await open(path, 'r+');
  try {
    await handle.write(bytes, 0, bytes.length, position);
  } finally {
    await handle.close();
  }
}
