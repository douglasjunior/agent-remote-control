import { createHash } from 'node:crypto';
import { join } from 'node:path';


const NODE_DIST = 'https://nodejs.org/dist';

/** The MinGit release bundled on Windows. Its checksum is read from the release at build time. */
export const MINGIT = { version: '2.56.1.2', tag: 'v2.56.1.windows.2' };

const SUPPORTED_TARGETS = new Set(['darwin-arm64', 'darwin-x64', 'win32-x64', 'linux-x64', 'linux-arm64']);

/** Entries of the Node.js archive that the app never runs. */
const NODE_UNUSED_ENTRIES = ['include', 'share', 'CHANGELOG.md', 'README.md', 'LICENSE'];

/** The pnpm version of a `packageManager` field (`pnpm@12.16.1`, optionally followed by `+sha512.<hash>`). */
export function parsePnpmVersion(packageManager) {
  const match = /^pnpm@(\d+\.\d+\.\d+)(?:\+.+)?$/.exec(String(packageManager ?? '').trim());
  if (!match) {
    throw new Error(`"${packageManager}" is not a pinned pnpm version.`);
  }
  return match[1];
}

/** Where the Corepack that ships with Node.js sits inside a toolchain folder. */
export function corepackScript(outDir, platform) {
  return platform === 'win32'
    ? join(outDir, 'bin', 'node_modules', 'corepack', 'dist', 'corepack.js')
    : join(outDir, 'lib', 'node_modules', 'corepack', 'dist', 'corepack.js');
}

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
    throw new Error(`There is no toolchain for ${platform}-${arch}.`);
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

/** The MinGit archive of a release and the API address that lists the release's assets with their digests. */
export function mingitArchive({ version, tag }) {
  const name = `MinGit-${version}-64-bit.zip`;
  return {
    name,
    url: `https://github.com/git-for-windows/git/releases/download/${tag}/${name}`,
    releaseUrl: `https://api.github.com/repos/git-for-windows/git/releases/tags/${tag}`,
  };
}

/** The SHA-256 that a GitHub release publishes as the `digest` of an asset (`sha256:<hex>`). */
export function parseAssetDigest(release, fileName) {
  const asset = Array.isArray(release?.assets) ? release.assets.find(candidate => candidate.name === fileName) : undefined;
  const match = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? '');
  if (!match) {
    throw new Error(`The release does not publish a SHA-256 for ${fileName}.`);
  }
  return match[1];
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/** MinGit's system config with long paths on, because task worktrees nest deep folders. */
export function withLongPaths(config) {
  const body = config === '' || config.endsWith('\n') ? config : `${config}\n`;
  return `${body}[core]\n\tlongpaths = true\n`;
}

/**
 * @typedef {object} ToolchainDependencies
 * @property {(url: string) => Promise<{ ok: boolean, status: number, arrayBuffer(): Promise<ArrayBuffer>, text(): Promise<string>, json(): Promise<any> }>} fetch
 * @property {(path: string) => Promise<string | undefined>} readText The file's text, or undefined when there is none.
 * @property {(path: string, content: string | Uint8Array) => Promise<void>} writeFile
 * @property {(path: string) => Promise<void>} mkdir
 * @property {(path: string) => Promise<void>} remove
 * @property {(archive: string, destination: string, stripComponents: number) => Promise<void>} extract
 * @property {(command: string, args: string[], env: Record<string, string>) => Promise<void>} run Runs a program of the target's platform.
 * @property {(message: string) => void} log
 */

async function download(deps, url) {
  const response = await deps.fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}.`);
  }
  return response;
}

async function downloadVerified(deps, url, expected, archivePath) {
  const bytes = new Uint8Array(await (await download(deps, url)).arrayBuffer());
  const actual = sha256(bytes);
  if (actual !== expected) {
    throw new Error(`The checksum of ${url} is ${actual}, expected ${expected}.`);
  }
  await deps.writeFile(archivePath, bytes);
}

/**
 * Puts the Node.js of the target (and MinGit on Windows) in `outDir`. `<outDir>/bin/node` (`node.exe` on Windows) is
 * the file the app forks the server with. Nothing is hard-coded about the downloads: the Node.js checksum comes from
 * the official `SHASUMS256.txt` of the release and the MinGit one from the GitHub release.
 *
 * @param {object} options
 * @param {Target} options.target
 * @param {string} options.nodeVersion A release tag such as `v24.23.0`.
 * @param {string} options.pnpmVersion The pnpm of the `packageManager` field, such as `12.16.1`.
 * @param {string} options.outDir
 * @param {{ version: string, tag: string }} [options.mingit]
 * @param {ToolchainDependencies} options.deps
 * @returns {Promise<{ skipped: boolean }>}
 */
export async function fetchToolchain({ target, nodeVersion, pnpmVersion, outDir, mingit = MINGIT, deps }) {
  const windows = target.platform === 'win32';
  const stamp = JSON.stringify({ nodeVersion, pnpmVersion, platform: target.platform, arch: target.arch, mingit: windows ? mingit.tag : null });
  const markerPath = join(outDir, 'toolchain.json');
  if (await deps.readText(markerPath) === stamp) {
    deps.log(`The toolchain of ${nodeVersion} for ${target.platform}-${target.arch} is already in ${outDir}.`);
    return { skipped: true };
  }

  await deps.remove(outDir);
  const downloads = join(outDir, '.downloads');
  await deps.mkdir(downloads);

  const node = nodeArchive(nodeVersion, target);
  deps.log(`Downloading ${node.name}`);
  const expectedNode = parseChecksum(await (await download(deps, node.checksumsUrl)).text(), node.name);
  const nodeArchivePath = join(downloads, node.name);
  await downloadVerified(deps, node.url, expectedNode, nodeArchivePath);

  if (windows) {
    // node.exe, npm.cmd and npx.cmd sit at the root of the archive folder: they go in bin/, where the app looks for them.
    await deps.mkdir(join(outDir, 'bin'));
    await deps.extract(nodeArchivePath, join(outDir, 'bin'), 1);
    await fetchMinGit(deps, mingit, downloads, join(outDir, 'git'));
  } else {
    await deps.extract(nodeArchivePath, outDir, 1);
    for (const entry of NODE_UNUSED_ENTRIES) {
      await deps.remove(join(outDir, entry));
    }
  }

  await deps.remove(downloads);
  await seedPnpm({ target, pnpmVersion, outDir, deps });
  await deps.writeFile(markerPath, stamp);
  return { skipped: false };
}

/**
 * Puts the pnpm shims in `<outDir>/bin` (Corepack's `corepack enable`, `.cmd` files on Windows) and downloads the pinned
 * pnpm and its native binary into `<outDir>/corepack`, the cache the app copies to the user's data folder, so the first project installs offline.
 * It runs the toolchain's own Node.js, so the target must be the platform of this machine.
 */
async function seedPnpm({ target, pnpmVersion, outDir, deps }) {
  const node = join(outDir, 'bin', target.platform === 'win32' ? 'node.exe' : 'node');
  const corepack = corepackScript(outDir, target.platform);
  const env = { COREPACK_HOME: join(outDir, 'corepack'), COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' };
  deps.log(`Preparing pnpm ${pnpmVersion}`);
  await deps.run(node, [corepack, 'enable', '--install-directory', join(outDir, 'bin'), 'pnpm'], env);
  await deps.run(node, [corepack, 'prepare', `pnpm@${pnpmVersion}`, '--activate'], env);
  // pnpm 11 and later download their native binary on first run and keep it in the cache.
  await deps.run(node, [corepack, 'pnpm', '--version'], env);
}

async function fetchMinGit(deps, mingit, downloads, gitDir) {
  const archive = mingitArchive(mingit);
  deps.log(`Downloading ${archive.name}`);
  const expected = parseAssetDigest(await (await download(deps, archive.releaseUrl)).json(), archive.name);
  const archivePath = join(downloads, archive.name);
  await downloadVerified(deps, archive.url, expected, archivePath);
  await deps.mkdir(gitDir);
  await deps.extract(archivePath, gitDir, 0);
  const configPath = join(gitDir, 'etc', 'gitconfig');
  await deps.writeFile(configPath, withLongPaths(await deps.readText(configPath) ?? ''));
}
