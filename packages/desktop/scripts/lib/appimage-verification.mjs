import { basename } from 'node:path';
import { parse } from 'yaml';

import { appImageUpdateInformation } from './appimage-updates.mjs';


/**
 * Checks a packaged AppImage against what the updaters read: the update information its runtime prints is the one
 * the electron-builder configuration gives, the `latest-linux.yml` feed of electron-updater has the file's size, SHA-512
 * and embedded block map size, and the header of `<AppImage>.zsync` has the file's length, SHA-1 and name. Throws one
 * error that lists every mismatch.
 *
 * @typedef {object} AppImageVerificationDependencies
 * @property {(path: string) => Promise<string>} readText
 * @property {(path: string, position: number, length: number) => Promise<Uint8Array>} read
 * @property {(path: string) => Promise<number>} size
 * @property {(path: string, algorithm: 'sha1' | 'sha512', encoding: 'hex' | 'base64') => Promise<string>} hash
 * @property {(command: string, args: string[]) => Promise<string>} run The standard output.
 *
 * @param {{ appImage: string, feed: string, config: string, deps: AppImageVerificationDependencies }} options The
 * AppImage, its `latest-linux*.yml` and the electron-builder configuration.
 * @returns {Promise<string>} What was checked.
 */
export async function verifyAppImage({ appImage, feed, config, deps }) {
  const fileName = basename(appImage);
  const feedEntries = parse(await deps.readText(feed));
  const expectedInformation = appImageUpdateInformation(parse(await deps.readText(config)), fileName, String(feedEntries.version));
  // The runtime prints the section and exits before it mounts anything, so FUSE is not needed. APPIMAGE_EXTRACT_AND_RUN
  // must stay unset: with it, the runtime runs the app with the argument instead.
  const information = (await deps.run(appImage, ['--appimage-updateinformation'])).trim();
  const size = await deps.size(appImage);
  const sha512 = await deps.hash(appImage, 'sha512', 'base64');
  const sha1 = await deps.hash(appImage, 'sha1', 'hex');
  const tail = await deps.read(appImage, size - 4, 4);
  const blockMapSize = new DataView(tail.buffer, tail.byteOffset, tail.byteLength).getUint32(0);
  const entry = feedEntries.files?.find(file => file.url === fileName);
  const zsync = zsyncHeader(await deps.readText(`${appImage}.zsync`));

  const checks = [
    ['update information', information, expectedInformation],
    [`${basename(feed)} size`, entry?.size, size],
    [`${basename(feed)} sha512`, entry?.sha512, sha512],
    [`${basename(feed)} blockMapSize`, entry?.blockMapSize, blockMapSize],
    ['.zsync Length', zsync.Length, String(size)],
    ['.zsync SHA-1', zsync['SHA-1'], sha1],
    ['.zsync URL', zsync.URL, fileName],
  ];
  const mismatches = checks
    .filter(([, actual, expected]) => actual !== expected)
    .map(([name, actual, expected]) => `${name} is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`);
  if (mismatches.length > 0) {
    throw new Error(`${fileName} is not ready for its updaters:\n- ${mismatches.join('\n- ')}`);
  }
  return `${fileName}: ${checks.map(([name]) => name).join(', ')} match.`;
}

/**
 * The fields of the text header of a `.zsync` file, which ends at the first empty line.
 *
 * @param {string} text
 * @returns {Record<string, string>}
 */
function zsyncHeader(text) {
  const header = text.slice(0, text.indexOf('\n\n'));
  return Object.fromEntries(header.split('\n').map((line) => {
    const separator = line.indexOf(': ');
    return [line.slice(0, separator), line.slice(separator + 2)];
  }));
}
