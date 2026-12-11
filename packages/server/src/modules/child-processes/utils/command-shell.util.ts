import type { CommandShell } from '../ports/user-shell-source.port.js';


/**
 * Loads the snapshot of the user's functions and aliases, then runs the command line with no positional parameters,
 * as `sh -c` would. `eval` parses the line after the snapshot is loaded: zsh parses a `-c` script whole, before any of
 * it runs, and expands an alias only while parsing.
 */
const SCRIPT = '. "$1"; eval "shift 2; $2"';

/** The arguments of `commandShell.path` that run `line` with the user's functions and aliases. */
export function commandShellArgs(commandShell: CommandShell, line: string): string[] {
  return ['-c', SCRIPT, 'arc', commandShell.snapshot, line];
}
