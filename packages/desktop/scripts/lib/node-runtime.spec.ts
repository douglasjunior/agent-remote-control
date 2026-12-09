import { join } from 'node:path';


import { bundledNode, fetchNode, nodeArchive, normalizeNodeVersion, parseChecksum, resolveTarget, sha256 } from './node-runtime.mjs';


type NodeRuntimeDependencies = Parameters<typeof fetchNode>[0]['deps'];

const NODE_ARCHIVE = new TextEncoder().encode('node archive');

type Fake = NodeRuntimeDependencies & {
  files: Map<string, string | Uint8Array>;
  calls: string[];
  responses: Map<string, { status: number; body: Uint8Array | string }>;
};

function createDependencies(): Fake {
  const files = new Map<string, string | Uint8Array>();
  const calls: string[] = [];
  const responses = new Map<string, { status: number; body: Uint8Array | string }>();
  return {
    files,
    calls,
    responses,
    fetch: async (url) => {
      calls.push(`fetch ${url}`);
      const { status, body } = responses.get(url) ?? { status: 404, body: '' };
      return {
        ok: status === 200,
        status,
        arrayBuffer: async () => (body as Uint8Array).slice().buffer as ArrayBuffer,
        text: async () => body as string,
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
    rename: async (from, to) => {
      calls.push(`rename ${from} -> ${to}`);
    },
    extract: async (archive, destination, strip) => {
      calls.push(`extract ${archive} -> ${destination} strip ${strip}`);
    },
    log: () => undefined,
  };
}

function serveNode(deps: Fake, version: string, target: ReturnType<typeof resolveTarget>, checksum = sha256(NODE_ARCHIVE)) {
  const archive = nodeArchive(version, target);
  deps.responses.set(archive.checksumsUrl, { status: 200, body: `${'a'.repeat(64)}  other.tar.gz\n${checksum}  ${archive.name}\n` });
  deps.responses.set(archive.url, { status: 200, body: NODE_ARCHIVE });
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

  it('should refuse a target without a Node.js build', () => {
    expect(() => resolveTarget('win32', 'arm64')).toThrow('There is no Node.js for win32-arm64.');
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


describe('bundledNode', () => {
  it('should be node.exe on Windows and node elsewhere, in bin', () => {
    expect(bundledNode('/res/node', 'win32')).toBe(join('/res/node', 'bin', 'node.exe'));
    expect(bundledNode('/res/node', 'darwin')).toBe(join('/res/node', 'bin', 'node'));
  });
});

describe('fetchNode', () => {
  const outDir = '/build/node';
  const unpacked = join(outDir, '.unpacked');

  it('should keep only the executable and the license of a verified archive on macOS and Linux', async () => {
    const deps = createDependencies();
    const target = resolveTarget('linux', 'x64');
    serveNode(deps, 'v24.23.0', target);

    const result = await fetchNode({ target, nodeVersion: 'v24.23.0', outDir, deps });

    expect(result).toEqual({ skipped: false });
    expect(deps.calls).toContain(`extract ${join(outDir, '.downloads', 'node-v24.23.0-linux-x64.tar.gz')} -> ${unpacked} strip 1`);
    expect(deps.calls).toContain(`rename ${join(unpacked, 'bin', 'node')} -> ${join(outDir, 'bin', 'node')}`);
    expect(deps.calls).toContain(`rename ${join(unpacked, 'LICENSE')} -> ${join(outDir, 'LICENSE')}`);
    expect(deps.calls).toContain(`remove ${unpacked}`);
    expect(deps.calls).toContain(`remove ${join(outDir, '.downloads')}`);
    expect(JSON.parse(deps.files.get(join(outDir, 'node.json')) as string)).toEqual({ nodeVersion: 'v24.23.0', platform: 'linux', arch: 'x64' });
  });

  it('should take node.exe from the root of the Windows archive', async () => {
    const deps = createDependencies();
    const target = resolveTarget('win32', 'x64');
    serveNode(deps, 'v24.23.0', target);

    await fetchNode({ target, nodeVersion: 'v24.23.0', outDir, deps });

    expect(deps.calls).toContain(`extract ${join(outDir, '.downloads', 'node-v24.23.0-win-x64.zip')} -> ${unpacked} strip 1`);
    expect(deps.calls).toContain(`rename ${join(unpacked, 'node.exe')} -> ${join(outDir, 'bin', 'node.exe')}`);
  });

  it('should refuse an archive whose checksum differs from the published one', async () => {
    const deps = createDependencies();
    const target = resolveTarget('darwin', 'arm64');
    serveNode(deps, 'v24.23.0', target, 'd'.repeat(64));

    await expect(fetchNode({ target, nodeVersion: 'v24.23.0', outDir, deps })).rejects.toThrow('The checksum of https://nodejs.org/dist/v24.23.0/node-v24.23.0-darwin-arm64.tar.gz is');

    expect(deps.calls.some(call => call.startsWith('extract'))).toBe(false);
    expect(deps.files.has(join(outDir, 'node.json'))).toBe(false);
  });

  it('should fail when a download is not answered', async () => {
    const deps = createDependencies();

    await expect(fetchNode({ target: resolveTarget('linux', 'x64'), nodeVersion: 'v24.23.0', outDir, deps }))
      .rejects.toThrow('https://nodejs.org/dist/v24.23.0/SHASUMS256.txt answered 404.');
  });

  it('should not download again when the folder already holds the same Node.js', async () => {
    const deps = createDependencies();
    const target = resolveTarget('darwin', 'x64');
    serveNode(deps, 'v24.23.0', target);
    await fetchNode({ target, nodeVersion: 'v24.23.0', outDir, deps });
    deps.calls.length = 0;

    expect(await fetchNode({ target, nodeVersion: 'v24.23.0', outDir, deps })).toEqual({ skipped: true });
    expect(deps.calls).toEqual([]);
  });

  it('should download again when the Node.js version changes', async () => {
    const deps = createDependencies();
    const target = resolveTarget('darwin', 'x64');
    serveNode(deps, 'v24.23.0', target);
    serveNode(deps, 'v24.24.0', target);
    await fetchNode({ target, nodeVersion: 'v24.23.0', outDir, deps });

    expect(await fetchNode({ target, nodeVersion: 'v24.24.0', outDir, deps })).toEqual({ skipped: false });
  });
});
