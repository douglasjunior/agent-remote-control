/** The error of a CLI missing from the `PATH`, coded as a failed spawn so the adapter reports it as one. */
export function missingCliError(command: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${command} is not on the PATH`), { code: 'ENOENT' });
}
