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

/** Packages of the agent CLIs that the ACP bridges carry as dependencies, by scope and by the name their platform packages start with. */
const AGENT_PACKAGE_PREFIXES = [
  { scope: '@anthropic-ai', prefix: 'claude-agent-sdk-' },
  { scope: '@openai', prefix: 'codex-' },
];

/** Folders inside the bridges' packages that may vendor a CLI binary. */
const AGENT_VENDOR_FOLDERS = ['@anthropic-ai/claude-agent-sdk/vendor', '@anthropic-ai/claude-agent-sdk/cli', '@openai/codex/vendor'];

/**
 * The agent CLIs inside a deployed server's `node_modules`: the platform packages of `@anthropic-ai/claude-agent-sdk`
 * (`claude-agent-sdk-<platform>-<arch>[-musl]`) and of `@openai/codex`, and the binary folders those packages may vendor.
 * The app runs the CLI the person installed, so these are several hundred MB it never executes.
 *
 * @param {string} nodeModules
 * @param {StagingDependencies} deps
 * @returns {Promise<string[]>}
 */
export async function selectAgentCliPaths(nodeModules, deps) {
  const paths = [];
  for (const { scope, prefix } of AGENT_PACKAGE_PREFIXES) {
    for (const name of await deps.list(join(nodeModules, scope))) {
      if (name.startsWith(prefix)) {
        paths.push(join(nodeModules, scope, name));
      }
    }
  }
  for (const folder of AGENT_VENDOR_FOLDERS) {
    const path = join(nodeModules, ...folder.split('/'));
    if (await deps.exists(path)) {
      paths.push(path);
    }
  }
  return paths;
}

/**
 * @typedef {object} StagingDependencies
 * @property {(command: string, args: string[], options: { cwd: string, env: Record<string, string | undefined> }) => Promise<void>} run
 * @property {(path: string) => Promise<boolean>} exists
 * @property {(path: string) => Promise<string[]>} list The names in a folder, none when it is missing.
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
 * @param {string} options.pnpm The command that runs pnpm.
 * @param {Record<string, string | undefined>} options.env
 * @param {StagingDependencies} options.deps
 */
export async function stageResources({ repoRoot, outDir, platform, pnpm, env, deps }) {
  const toolchainDir = join(outDir, 'toolchain');
  const node = toolchainNode(toolchainDir, platform);
  if (!await deps.exists(node)) {
    throw new Error(`${node} is missing: run fetch-toolchain.mjs first.`);
  }

  for (const name of ['protocol', 'server', 'web']) {
    deps.log(`Building ${name}`);
    await deps.run(pnpm, ['--filter', `${WORKSPACE_SCOPE}/${name}`, 'build'], { cwd: repoRoot, env });
  }

  const serverDir = join(outDir, 'server');
  const webDir = join(outDir, 'web');
  await deps.remove(serverDir);
  await deps.remove(webDir);

  deps.log('Deploying the server');
  await deps.run(
    pnpm,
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

  deps.log('Checking the native modules against the toolchain');
  await deps.run(node, ['-e', 'new (require("better-sqlite3"))(":memory:").close()'], { cwd: serverDir, env });
}
