import { createHash } from 'node:crypto';
import { join } from 'node:path';


const NODE_DIST = 'https://nodejs.org/dist';

const SUPPORTED_TARGETS = new Set(['darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64', 'linux-arm64']);

/**
 * @typedef {object} Target
 * @property {string} platform `process.platform` of the target.
 * @property {string} arch `process.arch` of the target.
 * @property {string} nodePlatform The platform name in Node.js archive names.
 * @property {'tar.gz' | 'zip'} extension
 */

/**
 * @param {string} platform
 * @param {string} arch
 * @returns {Target}
 */
export function resolveTarget(platform, arch) {
  if (!SUPPORTED_TARGETS.has(`${platform}-${arch}`)) {
    throw new Error(`There is no Node.js for ${platform}-${arch}.`);
  }
  const windows = platform === 'win32';
  return { platform, arch, nodePlatform: windows ? 'win' : platform, extension: windows ? 'zip' : 'tar.gz' };
}

/** The content of `.node-version`, with or without a leading `v`, as a Node.js release tag. */
export function normalizeNodeVersion(text) {
  const version = text.trim().replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`"${text.trim()}" is not an exact Node.js version.`);
  }
  return `v${version}`;
}

/**
 * @param {string} version A Node.js release tag such as `v24.23.0`.
 * @param {Target} target
 */
export function nodeArchive(version, target) {
  const name = `node-${version}-${target.nodePlatform}-${target.arch}.${target.extension}`;
  return { name, url: `${NODE_DIST}/${version}/${name}`, checksumsUrl: `${NODE_DIST}/${version}/SHASUMS256.txt` };
}

/** The SHA-256 that `SHASUMS256.txt` lists for `fileName`. */
export function parseChecksum(shasums, fileName) {
  for (const line of shasums.split(/\r?\n/)) {
    const match = /^([0-9a-f]{64}) [ *](.+)$/.exec(line.trim());
    if (match && match[2] === fileName) {
      return match[1];
    }
  }
  throw new Error(`${fileName} is not in SHASUMS256.txt.`);
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** The Node.js that the app runs the server with, inside the folder `fetchNode` fills. */
export function bundledNode(nodeDir, platform) {
  return join(nodeDir, 'bin', platform === 'win32' ? 'node.exe' : 'node');
}

/**
 * @typedef {object} NodeRuntimeDependencies
 * @property {(url: string) => Promise<{ ok: boolean, status: number, arrayBuffer(): Promise<ArrayBuffer>, text(): Promise<string> }>} fetch
 * @property {(path: string) => Promise<string | undefined>} readText The file's text, or undefined when there is none.
 * @property {(path: string, content: string | Uint8Array) => Promise<void>} writeFile
 * @property {(path: string) => Promise<void>} mkdir
 * @property {(path: string) => Promise<void>} remove
 * @property {(from: string, to: string) => Promise<void>} rename
 * @property {(archive: string, destination: string, stripComponents: number) => Promise<void>} extract
 * @property {(message: string) => void} log
 */

async function download(deps, url) {
  const response = await deps.fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}.`);
  }
  return response;
}

/**
 * Puts the Node.js executable of the target and its license in `outDir`: `bundledNode(outDir)` runs the server and the
 * ACP bridges, and nothing else of the archive ships (no npm, no Corepack): the projects and the agents use the
 * machine's own tools. The checksum comes from the official `SHASUMS256.txt` of the release.
 *
 * @param {object} options
 * @param {Target} options.target
 * @param {string} options.nodeVersion A release tag such as `v24.23.0`.
 * @param {string} options.outDir
 * @param {NodeRuntimeDependencies} options.deps
 * @returns {Promise<{ skipped: boolean }>}
 */
export async function fetchNode({ target, nodeVersion, outDir, deps }) {
  const stamp = JSON.stringify({ nodeVersion, platform: target.platform, arch: target.arch });
  const markerPath = join(outDir, 'node.json');
  if (await deps.readText(markerPath) === stamp) {
    deps.log(`Node.js ${nodeVersion} for ${target.platform}-${target.arch} is already in ${outDir}.`);
    return { skipped: true };
  }

  await deps.remove(outDir);
  const downloads = join(outDir, '.downloads');
  const unpacked = join(outDir, '.unpacked');
  await deps.mkdir(downloads);
  await deps.mkdir(unpacked);
  await deps.mkdir(join(outDir, 'bin'));

  const archive = nodeArchive(nodeVersion, target);
  deps.log(`Downloading ${archive.name}`);
  const expected = parseChecksum(await (await download(deps, archive.checksumsUrl)).text(), archive.name);
  const bytes = new Uint8Array(await (await download(deps, archive.url)).arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== expected) {
    throw new Error(`The checksum of ${archive.url} is ${actual}, expected ${expected}.`);
  }
  const archivePath = join(downloads, archive.name);
  await deps.writeFile(archivePath, bytes);
  await deps.extract(archivePath, unpacked, 1);

  // The Windows archive keeps node.exe at its root; the others keep node in bin/.
  const executable = target.platform === 'win32' ? join(unpacked, 'node.exe') : join(unpacked, 'bin', 'node');
  await deps.rename(executable, bundledNode(outDir, target.platform));
  await deps.rename(join(unpacked, 'LICENSE'), join(outDir, 'LICENSE'));
  await deps.remove(unpacked);
  await deps.remove(downloads);
  await deps.writeFile(markerPath, stamp);
  return { skipped: false };
}
