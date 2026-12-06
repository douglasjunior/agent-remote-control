import { join } from 'node:path';

import { toolchainNode } from './staging.mjs';


/** The environment the app gives the server, with a temporary data folder and nothing read from a `.env` file. */
export function smokeEnvironment({ resourcesDir, dataDir, workspaceDir, port }) {
  return {
    ARC_ENV_FILE: '',
    DATA_DIR: dataDir,
    WORKSPACE_DIR: workspaceDir,
    PORT: String(port),
    HOST: '127.0.0.1',
    WEB_STATIC_DIR: join(resourcesDir, 'web'),
    ARC_TOOLCHAIN_DIR: join(resourcesDir, 'toolchain'),
  };
}

/**
 * Polls `url` until it answers 200, and fails with the last answer after `attempts` tries.
 *
 * @param {string} url
 * @param {{ fetch: (url: string) => Promise<{ ok: boolean, status: number }>, sleep: (ms: number) => Promise<void>, attempts: number, intervalMs: number }} options
 */
export async function waitForHealth(url, { fetch, sleep, attempts, intervalMs }) {
  let last = 'no answer';
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        return;
      }
      last = `status ${response.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await sleep(intervalMs);
  }
  throw new Error(`${url} did not answer after ${attempts} tries (${last}).`);
}

/**
 * Starts the staged server with the toolchain's Node.js, the way the app does, waits for `GET /health` and stops it. It
 * catches a native module built for another runtime, a dependency the deploy dropped and a path that works only inside
 * the repository.
 *
 * @typedef {object} SmokeDependencies
 * @property {() => Promise<number>} freePort
 * @property {() => Promise<string>} makeTempDir
 * @property {(path: string) => Promise<void>} removeDir
 * @property {(path: string) => Promise<boolean>} exists
 * @property {(command: string, args: string[], options: { cwd: string, env: Record<string, string> }) => { exited: Promise<number | null>, output: () => string, stop: () => Promise<void> }} start
 * @property {(url: string) => Promise<{ ok: boolean, status: number }>} fetch
 * @property {(ms: number) => Promise<void>} sleep
 * @property {(message: string) => void} log
 *
 * @param {{ resourcesDir: string, platform: NodeJS.Platform, deps: SmokeDependencies, attempts?: number, intervalMs?: number }} options
 */
export async function runSmoke({ resourcesDir, platform, deps, attempts = 60, intervalMs = 500 }) {
  const serverDir = join(resourcesDir, 'server');
  const entry = join(serverDir, 'dist', 'main.js');
  const node = toolchainNode(join(resourcesDir, 'toolchain'), platform);
  for (const path of [entry, node]) {
    if (!await deps.exists(path)) {
      throw new Error(`${path} is missing: run fetch-toolchain.mjs and stage-resources.mjs first.`);
    }
  }
  const port = await deps.freePort();
  const tempDir = await deps.makeTempDir();
  const server = deps.start(node, [entry], {
    cwd: serverDir,
    env: smokeEnvironment({ resourcesDir, dataDir: join(tempDir, 'data'), workspaceDir: join(tempDir, 'projects'), port }),
  });
  try {
    deps.log(`Starting the staged server on port ${port}`);
    const exitedEarly = server.exited.then((code) => {
      throw new Error(`The staged server exited with ${code} before answering.\n${server.output()}`);
    });
    exitedEarly.catch(() => undefined);
    await Promise.race([waitForHealth(`http://127.0.0.1:${port}/health`, { fetch: deps.fetch, sleep: deps.sleep, attempts, intervalMs }), exitedEarly]);
    deps.log('The staged server answered /health');
  } catch (error) {
    deps.log(server.output());
    throw error;
  } finally {
    await server.stop();
    await deps.removeDir(tempDir);
  }
}
