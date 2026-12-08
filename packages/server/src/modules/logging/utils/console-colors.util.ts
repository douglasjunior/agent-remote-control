/**
 * Whether the server's console output carries colors: on a terminal, or when `FORCE_COLOR` asks for them (any value but
 * `0` and `false`; `pnpm dev` sets it, since it reads the server's output through a pipe and prints it to a terminal),
 * and never with `NO_COLOR`. Nest colors whenever `NO_COLOR` is unset, so a pipe (the desktop app's `server-output.log`,
 * Docker logs) would get escape codes.
 */
export function consoleColors(): boolean {
  if (process.env.NO_COLOR) {
    return false;
  }
  const force = process.env.FORCE_COLOR;
  return force === undefined ? Boolean(process.stdout.isTTY) : force !== '0' && force !== 'false';
}
