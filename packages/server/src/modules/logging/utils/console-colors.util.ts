/**
 * Whether the server's console output carries colors: on a terminal only, and never with `NO_COLOR`. Nest colors
 * whenever `NO_COLOR` is unset, so a pipe (the desktop app's `server-output.log`, Docker logs) would get escape codes.
 */
export function consoleColors(): boolean {
  return Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
}
