import { parseEnv } from 'node:util';

const DEFAULT_PORT = '3000';

/**
 * @typedef {object} PortHost
 * @property {NodeJS.ProcessEnv} env
 * @property {(path: string) => string} readFile Reads a text file, throwing the error of the file system.
 */

/**
 * The port of the server, from the environment or `.env`. The file is only read here: loaded into `process.env`, its
 * values would reach the server unexpanded (`$HOME/...` taken literally) and win over the server's own `.env` loading,
 * which expands them. A missing file means the default port; a file that cannot be read or parsed is an error, since
 * the server would read the same file and start on another port than the one waited on.
 *
 * @param {PortHost} host
 * @returns {string}
 */
export function serverPort({ env, readFile }) {
  if (env.PORT) return env.PORT;
  let text;
  try {
    text = readFile('.env');
  } catch (error) {
    if (error?.code === 'ENOENT') return DEFAULT_PORT;
    throw new Error(`Could not read .env: ${error?.message ?? error}`, { cause: error });
  }
  try {
    return parseEnv(text).PORT || DEFAULT_PORT;
  } catch (error) {
    throw new Error(`Could not parse .env: ${error?.message ?? error}`, { cause: error });
  }
}

/**
 * @typedef {object} WaitHost
 * @property {(url: string) => Promise<{ ok: boolean }>} fetch
 * @property {(ms: number) => Promise<void>} sleep
 * @property {() => boolean} cancelled Whether the wait is no longer wanted (the script is shutting down).
 */

/**
 * Polls `url` until it answers with a success status, or fails once `timeoutMs` have passed without an answer.
 * Resolves quietly when `cancelled` turns true.
 *
 * @param {string} url
 * @param {WaitHost} host
 * @param {{ timeoutMs?: number, intervalMs?: number }} [options]
 */
export async function waitForServer(url, { fetch, sleep, cancelled }, { timeoutMs = 120_000, intervalMs = 500 } = {}) {
  for (let waited = 0; waited < timeoutMs; waited += intervalMs) {
    if (cancelled()) return;
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // not listening yet
    }
    await sleep(intervalMs);
  }
  throw new Error(`The server did not answer ${url} within ${Math.round(timeoutMs / 1000)} s. Check the output of the server above.`);
}
