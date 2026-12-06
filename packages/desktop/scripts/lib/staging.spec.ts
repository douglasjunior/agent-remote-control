import { delimiter, join } from 'node:path';


import { findAgentCliFolders, isAgentCliFolder, selectAgentCliPaths, stageResources, toolchainNode, withPathInFront } from './staging.mjs';


type Run = { command: string; args: string[]; cwd: string; env: Record<string, string | undefined> };

function createDependencies(existing: string[], folders: Record<string, string[]> = {}, size = 0) {
  const runs: Run[] = [];
  const calls: string[] = [];
  const logs: string[] = [];
  const deps: StagingDependencies = {
    run: async (command, args, options) => {
      runs.push({ command, args, ...options });
    },
    exists: async path => existing.includes(path),
    listDirectories: async path => folders[path] ?? [],
    sizeOf: async () => size,
    remove: async (path) => {
      calls.push(`remove ${path}`);
    },
    copy: async (from, to) => {
      calls.push(`copy ${from} -> ${to}`);
    },
    log: (message) => {
      logs.push(message);
    },
  };
  return { deps, runs, calls, logs };
}

type StagingDependencies = Parameters<typeof stageResources>[0]['deps'];

const repoRoot = join('/repo');
const outDir = join('/repo', 'packages', 'desktop', 'build', 'resources');

describe('withPathInFront', () => {
  it('should put the folder first on the PATH', () => {
    expect(withPathInFront({ PATH: '/usr/bin', HOME: '/home' }, '/tc/bin')).toEqual({ PATH: `/tc/bin${delimiter}/usr/bin`, HOME: '/home' });
  });

  it('should keep the case of the variable on Windows', () => {
    expect(withPathInFront({ Path: 'C:\\Windows' }, 'C:\\tc\\bin')).toEqual({ Path: `C:\\tc\\bin${delimiter}C:\\Windows` });
  });

  it('should create the PATH when there is none', () => {
    expect(withPathInFront({}, '/tc/bin')).toEqual({ PATH: '/tc/bin' });
  });
});

describe('toolchainNode', () => {
  it('should name the file the app forks the server with', () => {
    expect(toolchainNode('/tc', 'darwin')).toBe(join('/tc', 'bin', 'node'));
    expect(toolchainNode('/tc', 'win32')).toBe(join('/tc', 'bin', 'node.exe'));
  });
});

describe('stageResources', () => {
  const node = join(outDir, 'toolchain', 'bin', 'node');

  it('should refuse to stage before the toolchain is fetched', async () => {
    const { deps, runs } = createDependencies([]);

    await expect(stageResources({ repoRoot, outDir, platform: 'linux', pnpm: 'pnpm', env: {}, deps }))
      .rejects.toThrow(`${node} is missing: run fetch-toolchain.mjs first.`);

    expect(runs).toEqual([]);
  });

  it('should build protocol, server and web in this order, then deploy the server with the toolchain first on the PATH', async () => {
    const { deps, runs } = createDependencies([node]);

    await stageResources({ repoRoot, outDir, platform: 'linux', pnpm: 'pnpm', env: { PATH: '/usr/bin' }, deps });

    expect(runs.slice(0, 3).map(run => run.args)).toEqual([
      ['--filter', '@agent-remote-control/protocol', 'build'],
      ['--filter', '@agent-remote-control/server', 'build'],
      ['--filter', '@agent-remote-control/web', 'build'],
    ]);
    expect(runs[3]).toMatchObject({
      command: 'pnpm',
      args: ['--filter', '@agent-remote-control/server', 'deploy', '--prod', '--config.node-linker=hoisted', join(outDir, 'server')],
      cwd: repoRoot,
      env: { PATH: `${join(outDir, 'toolchain', 'bin')}${delimiter}/usr/bin` },
    });
    expect(runs[2].env).toEqual({ PATH: '/usr/bin' });
  });

  it('should copy the server build, its templates and the web build beside the deploy', async () => {
    const { deps, calls } = createDependencies([node]);

    await stageResources({ repoRoot, outDir, platform: 'linux', pnpm: 'pnpm', env: {}, deps });

    expect(calls).toEqual([
      `remove ${join(outDir, 'server')}`,
      `remove ${join(outDir, 'web')}`,
      `copy ${join(repoRoot, 'packages', 'server', 'dist')} -> ${join(outDir, 'server', 'dist')}`,
      `copy ${join(repoRoot, 'packages', 'server', 'templates')} -> ${join(outDir, 'server', 'templates')}`,
      `copy ${join(repoRoot, 'packages', 'web', 'dist')} -> ${join(outDir, 'web')}`,
      ...['src', 'test', 'nest-cli.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'rstest.config.ts', 'rstest.config.e2e.ts', 'tsconfig.json', 'tsconfig.build.json', 'tsconfig.build.tsbuildinfo']
        .map(entry => `remove ${join(outDir, 'server', entry)}`),
    ]);
  });

  it('should load better-sqlite3 with the toolchain Node.js from the staged server', async () => {
    const { deps, runs } = createDependencies([node]);

    await stageResources({ repoRoot, outDir, platform: 'linux', pnpm: 'pnpm', env: { PATH: '/usr/bin' }, deps });

    expect(runs.at(-1)).toMatchObject({ command: node, cwd: join(outDir, 'server'), env: { PATH: '/usr/bin' } });
    expect(runs.at(-1)!.args.join(' ')).toContain('better-sqlite3');
  });

  it('should use node.exe on Windows', async () => {
    const windowsNode = join(outDir, 'toolchain', 'bin', 'node.exe');
    const { deps, runs } = createDependencies([windowsNode]);

    await stageResources({ repoRoot, outDir, platform: 'win32', pnpm: 'pnpm.cmd', env: {}, deps });

    expect(runs.at(-1)!.command).toBe(windowsNode);
    expect(runs[0].command).toBe('pnpm.cmd');
  });
});

describe('isAgentCliFolder', () => {
  it.each([
    ['@anthropic-ai', 'claude-agent-sdk-linux-x64', true],
    ['@anthropic-ai', 'claude-agent-sdk-linux-x64-musl', true],
    ['@openai', 'codex-darwin-arm64', true],
    ['@anthropic-ai', 'claude-agent-sdk', false],
    ['@openai', 'codex', false],
    ['@anthropic-ai', 'codex-linux-x64', false],
    ['@other', 'codex-linux-x64', false],
    ['', 'claude-agent-sdk-linux-x64', false],
  ])('should match %s/%s: %s', (scope, name, expected) => {
    expect(isAgentCliFolder(scope, name)).toBe(expected);
  });
});

describe('selectAgentCliPaths', () => {
  const modules = join('/server', 'node_modules');

  it('should select the platform packages and keep the packages that carry no binary', async () => {
    const { deps } = createDependencies([], {
      [join(modules, '@anthropic-ai')]: ['claude-agent-sdk', 'claude-agent-sdk-linux-x64', 'claude-agent-sdk-linux-x64-musl', 'sdk'],
      [join(modules, '@openai')]: ['codex', 'codex-darwin-arm64'],
    });

    expect(await selectAgentCliPaths(modules, deps)).toEqual([
      join(modules, '@anthropic-ai', 'claude-agent-sdk-linux-x64'),
      join(modules, '@anthropic-ai', 'claude-agent-sdk-linux-x64-musl'),
      join(modules, '@openai', 'codex-darwin-arm64'),
    ]);
  });

  it('should select nothing from a server without those packages', async () => {
    const { deps } = createDependencies([]);

    expect(await selectAgentCliPaths(modules, deps)).toEqual([]);
  });
});

describe('findAgentCliFolders', () => {
  const root = join('/server');

  it('should find an agent CLI package at any depth', async () => {
    const { deps } = createDependencies([], {
      [root]: ['node_modules', 'dist'],
      [join(root, 'node_modules')]: ['@openai', 'zod'],
      [join(root, 'node_modules', '@openai')]: ['codex', 'codex-linux-x64'],
      [join(root, 'node_modules', 'zod')]: ['node_modules'],
      [join(root, 'node_modules', 'zod', 'node_modules')]: ['@anthropic-ai'],
      [join(root, 'node_modules', 'zod', 'node_modules', '@anthropic-ai')]: ['claude-agent-sdk-win32-x64'],
    });

    expect(await findAgentCliFolders(root, deps)).toEqual([
      join(root, 'node_modules', '@openai', 'codex-linux-x64'),
      join(root, 'node_modules', 'zod', 'node_modules', '@anthropic-ai', 'claude-agent-sdk-win32-x64'),
    ]);
  });

  it('should find nothing in a clean server', async () => {
    const { deps } = createDependencies([], { [root]: ['node_modules'], [join(root, 'node_modules')]: ['@openai'], [join(root, 'node_modules', '@openai')]: ['codex'] });

    expect(await findAgentCliFolders(root, deps)).toEqual([]);
  });
});

describe('stageResources and the agent CLIs', () => {
  const outDir2 = join('/repo', 'packages', 'desktop', 'build', 'resources');
  const node = join(outDir2, 'toolchain', 'bin', 'node');
  const server = join(outDir2, 'server');
  const modules = join(server, 'node_modules');

  it('should remove the platform packages after the deploy and print the size of the staged server', async () => {
    const { deps, calls, logs } = createDependencies([node], { [join(modules, '@openai')]: ['codex', 'codex-linux-x64'] }, 5 * 1024 * 1024);

    await stageResources({ repoRoot, outDir: outDir2, platform: 'linux', pnpm: 'pnpm', env: {}, deps });

    expect(calls).toContain(`remove ${join(modules, '@openai', 'codex-linux-x64')}`);
    expect(calls).not.toContain(`remove ${join(modules, '@openai', 'codex')}`);
    expect(logs).toContain('Staged server: 5.0 MB');
  });

  it('should fail the build when an agent CLI is still in the staged server', async () => {
    const nested = join(modules, 'bridge', 'node_modules', '@openai');
    const { deps, runs } = createDependencies([node], {
      [server]: ['node_modules'],
      [modules]: ['bridge'],
      [join(modules, 'bridge')]: ['node_modules'],
      [join(modules, 'bridge', 'node_modules')]: ['@openai'],
      [nested]: ['codex-linux-x64'],
    });

    await expect(stageResources({ repoRoot, outDir: outDir2, platform: 'linux', pnpm: 'pnpm', env: {}, deps }))
      .rejects.toThrow(`The staged server still carries agent CLIs:\n${join(nested, 'codex-linux-x64')}`);

    expect(runs.every(run => run.command !== node)).toBe(true);
  });
});
