import { delimiter, join } from 'node:path';


const WORKSPACE_SCOPE = '@agent-remote-control';

/** The environment with `folder` first on the PATH, whatever the case of the variable's name (`Path` on Windows). */
export function withPathInFront(env, folder) {
  const key = Object.keys(env).find(name => name.toLowerCase() === 'path') ?? 'PATH';
  return { ...env, [key]: env[key] ? `${folder}${delimiter}${env[key]}` : folder };
}

/** The Node.js that the app forks the server with, inside a toolchain folder. */
export function toolchainNode(toolchainDir, platform) {
  return join(toolchainDir, 'bin', platform === 'win32' ? 'node.exe' : 'node');
}

/** What the deploy copies from the server package besides what runs: sources, tests and build configuration. */
const SERVER_UNUSED_ENTRIES = [
  'src', 'test', 'nest-cli.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'rstest.config.ts', 'rstest.config.e2e.ts',
  'tsconfig.json', 'tsconfig.build.json', 'tsconfig.build.tsbuildinfo',
];

/** The platform packages that carry an agent CLI binary, by scope and by the start of the folder name. */
const AGENT_PACKAGE_PREFIXES = [
  { scope: '@anthropic-ai', prefix: 'claude-agent-sdk-' },
  { scope: '@openai', prefix: 'codex-' },
];

/** Whether a folder is a platform package of an agent CLI: `@anthropic-ai/claude-agent-sdk-*` or `@openai/codex-*`. */
export function isAgentCliFolder(scope, name) {
  return AGENT_PACKAGE_PREFIXES.some(entry => entry.scope === scope && name.startsWith(entry.prefix));
}

/**
 * The agent CLI packages directly inside a deployed server's `node_modules`. `@anthropic-ai/claude-agent-sdk` and
 * `@openai/codex` themselves stay: the Claude bridge imports the first, and the second is a launcher without a binary.
 *
 * @param {string} nodeModules
 * @param {StagingDependencies} deps
 * @returns {Promise<string[]>}
 */
export async function selectAgentCliPaths(nodeModules, deps) {
  const paths = [];
  for (const { scope } of AGENT_PACKAGE_PREFIXES) {
    for (const name of await deps.listDirectories(join(nodeModules, scope))) {
      if (isAgentCliFolder(scope, name)) {
        paths.push(join(nodeModules, scope, name));
      }
    }
  }
  return paths;
}

/** Every folder under `root`, at any depth, that is an agent CLI package. Symbolic links are not followed. */
export async function findAgentCliFolders(root, deps, scope = '') {
  const found = [];
  for (const name of await deps.listDirectories(root)) {
    const path = join(root, name);
    if (isAgentCliFolder(scope, name)) {
      found.push(path);
    } else {
      found.push(...await findAgentCliFolders(path, deps, name));
    }
  }
  return found;
}

/**
 * @typedef {object} StagingDependencies
 * @property {(command: string, args: string[], options: { cwd: string, env: Record<string, string | undefined> }) => Promise<void>} run
 * @property {(args: string[], options: { cwd: string, env: Record<string, string | undefined> }) => Promise<void>} runPnpm
 * @property {(path: string) => Promise<boolean>} exists
 * @property {(path: string) => Promise<string[]>} listDirectories The folders inside a folder, none when it is missing.
 * @property {(path: string) => Promise<number>} sizeOf The bytes a folder holds.
 * @property {(path: string) => Promise<void>} remove
 * @property {(from: string, to: string) => Promise<void>} copy
 * @property {(message: string) => void} log
 */

/**
 * Builds what electron-builder ships as `extraResources` into `<outDir>/server` and `<outDir>/web`, next to the
 * `<outDir>/toolchain` that `fetch-toolchain.mjs` filled.
 *
 * The server is a production-only, hoisted deploy: electron-builder copies pnpm's symlinked layout unreliably on
 * Windows. The deploy runs with the toolchain's Node.js first on the PATH, so the install scripts of `better-sqlite3`
 * download the prebuilt binary of the Node.js that will load it, not of Electron's and not of the machine's Node.js.
 *
 * @param {object} options
 * @param {string} options.repoRoot
 * @param {string} options.outDir
 * @param {string} options.platform The target's `process.platform`.
 * @param {Record<string, string | undefined>} options.env
 * @param {StagingDependencies} options.deps
 */
export async function stageResources({ repoRoot, outDir, platform, env, deps }) {
  const toolchainDir = join(outDir, 'toolchain');
  const node = toolchainNode(toolchainDir, platform);
  if (!await deps.exists(node)) {
    throw new Error(`${node} is missing: run fetch-toolchain.mjs first.`);
  }

  for (const name of ['protocol', 'server', 'web']) {
    deps.log(`Building ${name}`);
    await deps.runPnpm(['--filter', `${WORKSPACE_SCOPE}/${name}`, 'build'], { cwd: repoRoot, env });
  }

  const serverDir = join(outDir, 'server');
  const webDir = join(outDir, 'web');
  await deps.remove(serverDir);
  await deps.remove(webDir);

  deps.log('Deploying the server');
  await deps.runPnpm(
    ['--filter', `${WORKSPACE_SCOPE}/server`, 'deploy', '--prod', '--config.node-linker=hoisted', serverDir],
    { cwd: repoRoot, env: withPathInFront(env, join(toolchainDir, 'bin')) },
  );

  // The deploy carries the dependencies; the build output and the project templates sit beside `dist/` as in the Docker image.
  await deps.copy(join(repoRoot, 'packages', 'server', 'dist'), join(serverDir, 'dist'));
  await deps.copy(join(repoRoot, 'packages', 'server', 'templates'), join(serverDir, 'templates'));
  await deps.copy(join(repoRoot, 'packages', 'web', 'dist'), webDir);

  for (const entry of SERVER_UNUSED_ENTRIES) {
    await deps.remove(join(serverDir, entry));
  }
  for (const path of await selectAgentCliPaths(join(serverDir, 'node_modules'), deps)) {
    deps.log(`Removing ${path}`);
    await deps.remove(path);
  }

  // A new release of a bridge must not slip a CLI back in, at any depth.
  const leftovers = await findAgentCliFolders(serverDir, deps);
  if (leftovers.length > 0) {
    throw new Error(`The staged server still carries agent CLIs:\n${leftovers.join('\n')}`);
  }
  deps.log(`Staged server: ${(await deps.sizeOf(serverDir) / 1024 / 1024).toFixed(1)} MB`);

  deps.log('Checking the native modules against the toolchain');
  await deps.run(node, ['-e', 'new (require("better-sqlite3"))(":memory:").close()'], { cwd: serverDir, env });
}
