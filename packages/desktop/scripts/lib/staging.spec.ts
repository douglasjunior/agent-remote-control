import { delimiter, join } from 'node:path';


import { selectAgentCliPaths, stageResources, toolchainNode, withPathInFront } from './staging.mjs';


type Run = { command: string; args: string[]; cwd: string; env: Record<string, string | undefined> };

function createDependencies(existing: string[], folders: Record<string, string[]> = {}) {
  const runs: Run[] = [];
  const calls: string[] = [];
  const deps: StagingDependencies = {
    run: async (command, args, options) => {
      runs.push({ command, args, ...options });
    },
    exists: async path => existing.includes(path),
    list: async path => folders[path] ?? [],
    remove: async (path) => {
      calls.push(`remove ${path}`);
    },
    copy: async (from, to) => {
      calls.push(`copy ${from} -> ${to}`);
    },
    log: () => undefined,
  };
  return { deps, runs, calls };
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

describe('selectAgentCliPaths', () => {
  const modules = join('/server', 'node_modules');

  it('should select the platform packages of the Claude and Codex CLIs and the folders they vendor', async () => {
    const { deps } = createDependencies([join(modules, '@openai', 'codex', 'vendor')], {
      [join(modules, '@anthropic-ai')]: ['claude-agent-sdk', 'claude-agent-sdk-linux-x64', 'claude-agent-sdk-linux-x64-musl', 'sdk'],
      [join(modules, '@openai')]: ['codex', 'codex-darwin-arm64'],
    });

    expect(await selectAgentCliPaths(modules, deps)).toEqual([
      join(modules, '@anthropic-ai', 'claude-agent-sdk-linux-x64'),
      join(modules, '@anthropic-ai', 'claude-agent-sdk-linux-x64-musl'),
      join(modules, '@openai', 'codex-darwin-arm64'),
      join(modules, '@openai', 'codex', 'vendor'),
    ]);
  });

  it('should select nothing from a server without those packages', async () => {
    const { deps } = createDependencies([]);

    expect(await selectAgentCliPaths(modules, deps)).toEqual([]);
  });
});

describe('stageResources without agent CLIs', () => {
  it('should remove the agent CLIs after the deploy and before the native check', async () => {
    const outDir2 = join('/repo', 'packages', 'desktop', 'build', 'resources');
    const node = join(outDir2, 'toolchain', 'bin', 'node');
    const modules = join(outDir2, 'server', 'node_modules');
    const { deps, calls, runs } = createDependencies([node], { [join(modules, '@openai')]: ['codex-linux-x64'] });

    await stageResources({ repoRoot, outDir: outDir2, platform: 'linux', pnpm: 'pnpm', env: {}, deps });

    expect(calls.at(-1)).toBe(`remove ${join(modules, '@openai', 'codex-linux-x64')}`);
    expect(calls.indexOf(`remove ${join(outDir2, 'server', 'src')}`)).toBeLessThan(calls.length - 1);
    expect(runs.at(-1)!.command).toBe(node);
  });
});
