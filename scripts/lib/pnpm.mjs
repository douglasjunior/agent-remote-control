/** Characters that `cmd.exe` passes through an argument without quoting. */
const PLAIN_ARGUMENT = /^[\w@:.,/\\=+-]+$/;

/**
 * An argument as the `cmd.exe` that runs `pnpm.cmd` reads it. Double quotes keep spaces and the operators `&|<>^()` literal,
 * but `cmd.exe` expands `%VAR%` and a line break ends the command even inside them, and a `"` cannot be escaped, so those
 * are refused instead of changing what pnpm receives.
 */
function quoteForCmd(argument) {
  if (/["%\r\n]/.test(argument)) {
    throw new Error(`Cannot pass ${JSON.stringify(argument)} to pnpm through cmd.exe.`);
  }
  if (PLAIN_ARGUMENT.test(argument)) return argument;
  // Trailing backslashes would escape the closing quote when the program parses its command line.
  return `"${argument.replace(/\\+$/, '$&$&')}"`;
}

/**
 * How to start pnpm with `args` on a platform, for `spawn`, `spawnSync` or `execFile`: `{ command, args, shell }`.
 *
 * pnpm is found on the PATH under the name Corepack and the standalone installer give it, so the script works whether it
 * runs through pnpm or directly. On Windows that name is `pnpm.cmd`, a batch file that Node.js starts only through a
 * shell (it refuses with EINVAL otherwise, and a bare `pnpm` fails with ENOENT), so the arguments are quoted for
 * `cmd.exe` here. Elsewhere pnpm is a plain executable.
 *
 * @param {string[]} args
 * @param {NodeJS.Platform} [platform]
 * @returns {{ command: string, args: string[], shell: boolean }}
 */
export function pnpmInvocation(args, platform = process.platform) {
  if (platform === 'win32') {
    return { command: 'pnpm.cmd', args: args.map(quoteForCmd), shell: true };
  }
  return { command: 'pnpm', args, shell: false };
}
