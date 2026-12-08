import { join } from 'node:path';


import {
  corepackScript,
  fetchToolchain,
  MINGIT,
  mingitArchive,
  nodeArchive,
  normalizeNodeVersion,
  parseAssetDigest,
  parseChecksum,
  parsePnpmVersion,
  resolveTarget,
  sha256,
  withLongPaths,
} from './toolchain.mjs';


type ToolchainDependencies = Parameters<typeof fetchToolchain>[0]['deps'];

const NODE_ARCHIVE = new TextEncoder().encode('node archive');
const MINGIT_ARCHIVE = new TextEncoder().encode('mingit archive');

type Fake = ToolchainDependencies & {
  files: Map<string, string | Uint8Array>;
  calls: string[];
  runs: { command: string; args: string[]; env: Record<string, string> }[];
  responses: Map<string, { status: number; body: Uint8Array | string | object }>;
};

function createDependencies(): Fake {
  const files = new Map<string, string | Uint8Array>();
  const calls: string[] = [];
  const runs: Fake['runs'] = [];
  const responses = new Map<string, { status: number; body: Uint8Array | string | object }>();
  return {
    files,
    calls,
    runs,
    responses,
    fetch: async (url) => {
      calls.push(`fetch ${url}`);
      const { status, body } = responses.get(url) ?? { status: 404, body: '' };
      return {
        ok: status === 200,
        status,
        arrayBuffer: async () => (body as Uint8Array).slice().buffer as ArrayBuffer,
        text: async () => body as string,
        json: async () => body,
      };
    },
    readText: async path => files.get(path) as string | undefined,
    writeFile: async (path, content) => {
      calls.push(`write ${path}`);
      files.set(path, content);
    },
    mkdir: async (path) => {
      calls.push(`mkdir ${path}`);
    },
    remove: async (path) => {
      calls.push(`remove ${path}`);
      for (const key of [...files.keys()]) {
        if (key === path || key.startsWith(`${path}/`)) {
          files.delete(key);
        }
      }
    },
    extract: async (archive, destination, strip) => {
      calls.push(`extract ${archive} -> ${destination} strip ${strip}`);
    },
    run: async (command, args, env) => {
      runs.push({ command, args, env });
    },
    log: () => undefined,
  };
}

function serveNode(deps: Fake, version: string, target: ReturnType<typeof resolveTarget>, checksum = sha256(NODE_ARCHIVE)) {
  const archive = nodeArchive(version, target);
  deps.responses.set(archive.checksumsUrl, { status: 200, body: `${'a'.repeat(64)}  other.tar.gz\n${checksum}  ${archive.name}\n` });
  deps.responses.set(archive.url, { status: 200, body: NODE_ARCHIVE });
}

function serveMinGit(deps: Fake, digest = `sha256:${sha256(MINGIT_ARCHIVE)}`) {
  const archive = mingitArchive(MINGIT);
  deps.responses.set(archive.releaseUrl, { status: 200, body: { assets: [{ name: archive.name, digest }] } });
  deps.responses.set(archive.url, { status: 200, body: MINGIT_ARCHIVE });
}

describe('resolveTarget', () => {
  it.each([
    ['darwin', 'arm64', 'darwin', 'tar.gz'],
    ['darwin', 'x64', 'darwin', 'tar.gz'],
    ['linux', 'x64', 'linux', 'tar.gz'],
    ['win32', 'x64', 'win', 'zip'],
  ])('should resolve %s %s', (platform, arch, nodePlatform, extension) => {
    expect(resolveTarget(platform, arch)).toEqual({ platform, arch, nodePlatform, extension });
  });

  it('should refuse a target without a toolchain', () => {
    expect(() => resolveTarget('win32', 'arm64')).toThrow('There is no toolchain for win32-arm64.');
  });
});

describe('normalizeNodeVersion', () => {
  it('should accept the file content with or without the v', () => {
    expect(normalizeNodeVersion('24.23.0\n')).toBe('v24.23.0');
    expect(normalizeNodeVersion('v24.23.0')).toBe('v24.23.0');
  });

  it('should refuse a range', () => {
    expect(() => normalizeNodeVersion('24')).toThrow('"24" is not an exact Node.js version.');
  });
});

describe('nodeArchive', () => {
  it('should build the official download addresses', () => {
    expect(nodeArchive('v24.23.0', resolveTarget('darwin', 'arm64'))).toEqual({
      name: 'node-v24.23.0-darwin-arm64.tar.gz',
      url: 'https://nodejs.org/dist/v24.23.0/node-v24.23.0-darwin-arm64.tar.gz',
      checksumsUrl: 'https://nodejs.org/dist/v24.23.0/SHASUMS256.txt',
    });
    expect(nodeArchive('v24.23.0', resolveTarget('win32', 'x64')).name).toBe('node-v24.23.0-win-x64.zip');
  });
});

describe('parseChecksum', () => {
  const hash = 'b'.repeat(64);

  it('should read the hash of a file, whatever the line ending', () => {
    expect(parseChecksum(`${'a'.repeat(64)}  x.zip\r\n${hash}  node.zip\r\n`, 'node.zip')).toBe(hash);
  });

  it('should read the binary-mode marker', () => {
    expect(parseChecksum(`${hash} *node.zip`, 'node.zip')).toBe(hash);
  });

  it('should fail when the file is not listed', () => {
    expect(() => parseChecksum(`${hash}  other.zip\nnot a line`, 'node.zip')).toThrow('node.zip is not in SHASUMS256.txt.');
  });
});

describe('parsePnpmVersion', () => {
  it('should read the pinned version, with or without a hash', () => {
    expect(parsePnpmVersion('pnpm@12.16.1')).toBe('12.16.1');
    expect(parsePnpmVersion('pnpm@12.16.1+sha512.abc')).toBe('12.16.1');
  });

  it.each(['npm@10.0.0', 'pnpm@^12', undefined])('should refuse %s', (value) => {
    expect(() => parsePnpmVersion(value)).toThrow('is not a pinned pnpm version.');
  });
});

describe('corepackScript', () => {
  it('should sit in lib on macOS and Linux and in bin on Windows', () => {
    expect(corepackScript('/t', 'linux')).toBe(join('/t', 'lib', 'node_modules', 'corepack', 'dist', 'corepack.js'));
    expect(corepackScript('/t', 'win32')).toBe(join('/t', 'bin', 'node_modules', 'corepack', 'dist', 'corepack.js'));
  });
});

describe('MinGit', () => {
  it('should build the release addresses', () => {
    expect(mingitArchive({ version: '2.47.1', tag: 'v2.47.1.windows.1' })).toEqual({
      name: 'MinGit-2.47.1-64-bit.zip',
      url: 'https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/MinGit-2.47.1-64-bit.zip',
      releaseUrl: 'https://api.github.com/repos/git-for-windows/git/releases/tags/v2.47.1.windows.1',
    });
  });

  it('should read the digest of an asset', () => {
    const digest = `sha256:${'c'.repeat(64)}`;

    expect(parseAssetDigest({ assets: [{ name: 'a.zip', digest: 'sha256:x' }, { name: 'b.zip', digest }] }, 'b.zip')).toBe('c'.repeat(64));
  });

  it.each([
    ['an asset without a valid digest', { assets: [{ name: 'a.zip', digest: 'sha1:abc' }] }],
    ['a missing asset', { assets: [] }],
    ['a release without assets', {}],
    ['no release', undefined],
  ])('should fail on %s', (_name, release) => {
    expect(() => parseAssetDigest(release, 'a.zip')).toThrow('The release does not publish a SHA-256 for a.zip.');
  });

  it('should turn long paths on without losing the existing config', () => {
    expect(withLongPaths('')).toBe('[core]\n\tlongpaths = true\n');
    expect(withLongPaths('[http]\n\tsslBackend = schannel')).toBe('[http]\n\tsslBackend = schannel\n[core]\n\tlongpaths = true\n');
    expect(withLongPaths('[a]\n')).toBe('[a]\n[core]\n\tlongpaths = true\n');
  });
});

describe('fetchToolchain', () => {
  const outDir = '/build/toolchain';

  it('should unpack a verified Node.js archive into the toolchain folder on macOS and Linux', async () => {
    const deps = createDependencies();
    const target = resolveTarget('linux', 'x64');
    serveNode(deps, 'v24.23.0', target);

    const result = await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });

    expect(result).toEqual({ skipped: false });
    expect(deps.calls).toContain(`extract ${join(outDir, '.downloads', 'node-v24.23.0-linux-x64.tar.gz')} -> ${outDir} strip 1`);
    expect(deps.calls).toContain(`remove ${join(outDir, 'include')}`);
    expect(deps.calls).toContain(`remove ${join(outDir, '.downloads')}`);
    expect(deps.calls.filter(call => call.startsWith('fetch '))).toHaveLength(2);
    expect(JSON.parse(deps.files.get(join(outDir, 'toolchain.json')) as string)).toEqual({
      nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', platform: 'linux', arch: 'x64', mingit: null,
    });
  });

  it('should enable the pnpm shims and seed the Corepack cache with the pinned pnpm', async () => {
    const deps = createDependencies();
    const target = resolveTarget('darwin', 'arm64');
    serveNode(deps, 'v24.23.0', target);

    await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });

    const env = { COREPACK_HOME: join(outDir, 'corepack'), COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' };
    const script = corepackScript(outDir, 'darwin');
    expect(deps.runs).toEqual([
      { command: join(outDir, 'bin', 'node'), args: [script, 'enable', '--install-directory', join(outDir, 'bin'), 'pnpm'], env },
      { command: join(outDir, 'bin', 'node'), args: [script, 'prepare', 'pnpm@12.16.1', '--activate'], env },
      { command: join(outDir, 'bin', 'node'), args: [script, 'pnpm', '--version'], env },
    ]);
  });

  it('should run the Windows node.exe for the pnpm shims', async () => {
    const deps = createDependencies();
    const target = resolveTarget('win32', 'x64');
    serveNode(deps, 'v24.23.0', target);
    serveMinGit(deps);

    await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });

    expect(deps.runs[0].command).toBe(join(outDir, 'bin', 'node.exe'));
    expect(deps.runs[0].args[0]).toBe(corepackScript(outDir, 'win32'));
  });

  it('should refuse an archive whose checksum differs from the published one', async () => {
    const deps = createDependencies();
    const target = resolveTarget('darwin', 'arm64');
    serveNode(deps, 'v24.23.0', target, 'd'.repeat(64));

    await expect(fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps })).rejects.toThrow('The checksum of https://nodejs.org/dist/v24.23.0/node-v24.23.0-darwin-arm64.tar.gz is');

    expect(deps.calls.some(call => call.startsWith('extract'))).toBe(false);
    expect(deps.files.has(join(outDir, 'toolchain.json'))).toBe(false);
  });

  it('should fail when a download is not answered', async () => {
    const deps = createDependencies();

    await expect(fetchToolchain({ target: resolveTarget('linux', 'x64'), nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps }))
      .rejects.toThrow('https://nodejs.org/dist/v24.23.0/SHASUMS256.txt answered 404.');
  });

  it('should leave the node and the npm shims in bin and bring MinGit with long paths on Windows', async () => {
    const deps = createDependencies();
    const target = resolveTarget('win32', 'x64');
    serveNode(deps, 'v24.23.0', target);
    serveMinGit(deps);
    const readText = deps.readText;
    deps.readText = async path => path === join(outDir, 'git', 'etc', 'gitconfig') ? '[core]\n\tautocrlf = true\n' : readText(path);

    await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });

    expect(deps.calls).toContain(`extract ${join(outDir, '.downloads', 'node-v24.23.0-win-x64.zip')} -> ${join(outDir, 'bin')} strip 1`);
    expect(deps.calls).toContain(`extract ${join(outDir, '.downloads', 'MinGit-2.56.1.2-64-bit.zip')} -> ${join(outDir, 'git')} strip 0`);
    expect(deps.files.get(join(outDir, 'git', 'etc', 'gitconfig'))).toBe('[core]\n\tautocrlf = true\n[core]\n\tlongpaths = true\n');
    expect(deps.calls.some(call => call === `remove ${join(outDir, 'include')}`)).toBe(false);
  });

  it('should create the MinGit config when the archive has none', async () => {
    const deps = createDependencies();
    const target = resolveTarget('win32', 'x64');
    serveNode(deps, 'v24.23.0', target);
    serveMinGit(deps);

    await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });

    expect(deps.files.get(join(outDir, 'git', 'etc', 'gitconfig'))).toBe('[core]\n\tlongpaths = true\n');
  });

  it('should refuse a MinGit archive that does not match the release digest', async () => {
    const deps = createDependencies();
    const target = resolveTarget('win32', 'x64');
    serveNode(deps, 'v24.23.0', target);
    serveMinGit(deps, `sha256:${'e'.repeat(64)}`);

    await expect(fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps })).rejects.toThrow('MinGit-2.56.1.2-64-bit.zip is');
  });

  it('should not download again when the folder already holds the same toolchain', async () => {
    const deps = createDependencies();
    const target = resolveTarget('darwin', 'x64');
    serveNode(deps, 'v24.23.0', target);
    await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });
    deps.calls.length = 0;

    const result = await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });

    expect(result).toEqual({ skipped: true });
    expect(deps.calls).toEqual([]);
  });

  it('should download again when the Node.js version changes', async () => {
    const deps = createDependencies();
    const target = resolveTarget('darwin', 'x64');
    serveNode(deps, 'v24.23.0', target);
    serveNode(deps, 'v24.24.0', target);
    await fetchToolchain({ target, nodeVersion: 'v24.23.0', pnpmVersion: '12.16.1', outDir, deps });

    const result = await fetchToolchain({ target, nodeVersion: 'v24.24.0', pnpmVersion: '12.16.1', outDir, deps });

    expect(result).toEqual({ skipped: false });
  });
});
