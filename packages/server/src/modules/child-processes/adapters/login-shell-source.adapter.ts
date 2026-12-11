import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';
import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { chmod, mkdir, rename } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import type { IChildProcessRegistryPort } from '../ports/child-process-registry.port.js';
import type { IUserShellSourcePort, UserShellRead } from '../ports/user-shell-source.port.js';
import { withoutServerVariables } from '../utils/server-variables.util.js';


const READ_TIMEOUT_MS = 10_000;

/** Enclose the variables the shell prints, since its startup files, and its logout files after them, may print text of their own. */
const VARIABLES_START = '__ARC_SHELL_VARIABLES__';
const VARIABLES_END = '__ARC_SHELL_VARIABLES_END__';

/**
 * The script and the file of the read travel as variables named with this prefix, so no path is quoted into a command
 * line of any shell. The printed variables leave them out, and with them the markers the script holds.
 */
const READ_PREFIX = 'ARC_SHELL_';
const READ_VARIABLES = {
  snapshot: `${READ_PREFIX}SNAPSHOT`,
  node: `${READ_PREFIX}NODE`,
  print: `${READ_PREFIX}PRINT`,
} as const;

const PRINT_VARIABLES = [
  `const variables = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith(${JSON.stringify(READ_PREFIX)})));`,
  `process.stdout.write(${JSON.stringify(`\n${VARIABLES_START}`)} + JSON.stringify(variables) + ${JSON.stringify(`${VARIABLES_END}\n`)});`,
].join(' ');
const PRINT_COMMAND = `"$${READ_VARIABLES.node}" -e "$${READ_VARIABLES.print}"`;

/**
 * Writes the regular aliases and the functions a command calls: an autoloaded function is loaded first, and one that
 * does not load is left out. The functions a shell calls by itself (completion, hooks, the handler of a missing
 * command) are left out, since they would run in every command shell. zsh runs a `TRAP*` function of the read's own
 * shell while the snapshot is written, so the read drops them first; a global alias would rewrite words anywhere in a
 * command line. `>|` writes over a file left by an earlier read, whatever `noclobber` says.
 */
const ZSH_SNAPSHOT = [
  'builtin unfunction -m "TRAP*";',
  '{ builtin alias -rL;',
  'for f in ${(k)functions}; do',
  'case $f in _*|precmd|preexec|chpwd|periodic|zshaddhistory|zshexit|command_not_found_handler) continue ;; esac;',
  'builtin autoload +X -- "$f" 2>/dev/null;',
  '[[ $functions[$f] == *"builtin autoload -X"* ]] || builtin typeset -f -- "$f";',
  `done; } >| "$${READ_VARIABLES.snapshot}"`,
].join(' ');

/** Bash expands aliases outside an interactive shell only once told to. */
const BASH_SNAPSHOT = [
  '{ builtin echo "shopt -s expand_aliases"; builtin alias -p;',
  'for f in $(compgen -A function); do',
  'case "$f" in _*|command_not_found_handle) ;; *) builtin declare -f -- "$f" ;; esac;',
  `done; } >| "$${READ_VARIABLES.snapshot}"`,
].join(' ');

type ShellReading = {
  /** The flags before the script: a login and interactive shell reads what a terminal does. */
  readonly flags: string;
  /** Writes the snapshot of the functions and aliases; `null` for a shell whose functions the server cannot load. */
  readonly snapshot: string | null;
  /** A shell with no functions of its own (POSIX `sh`, as in a container), which is no problem. */
  readonly plain?: true;
};

/** A csh accepts `-l` only alone, and reads its `.cshrc` or `.tcshrc` with `-c` too. Any other shell reads as `sh`. */
const SHELLS: Readonly<Record<string, ShellReading>> = {
  zsh: { flags: '-ilc', snapshot: ZSH_SNAPSHOT },
  bash: { flags: '-ilc', snapshot: BASH_SNAPSHOT },
  sh: { flags: '-ilc', snapshot: null, plain: true },
  dash: { flags: '-ilc', snapshot: null, plain: true },
  csh: { flags: '-c', snapshot: null },
  tcsh: { flags: '-c', snapshot: null },
};
const OTHER_SHELL: ShellReading = { flags: '-ilc', snapshot: null };

/**
 * Runs the user's login shell, which reads the same startup files a terminal does, and takes what it exports, printed
 * by Node.js as JSON; the shell starts without the server's own variables, so no secret of the server reaches its
 * startup files. For zsh and bash it also writes its functions and aliases to `DATA_DIR/shell/snapshot.<shell>` (the
 * folder `0700`, the file `0600`), replaced whole once the read ends well. Stdin is closed, because an interactive
 * startup file that reads the terminal would wait forever. The read ends once the variables are printed, since a
 * program a startup file leaves in the background keeps the output open after the shell exits; the shell is
 * registered, so a read still running when the server stops, or past its time, ends with what it started.
 */
@Injectable()
export class LoginShellSourceAdapter implements IUserShellSourcePort {
  readonly windows = false;
  private readonly logger = new Logger(LoginShellSourceAdapter.name);

  constructor(private readonly dataDirectory: DataDirectoryService, private readonly registry: IChildProcessRegistryPort) {}

  async read(): Promise<UserShellRead> {
    const path = process.env.SHELL?.trim() || '/bin/sh';
    const name = basename(path);
    const reading = SHELLS[name] ?? OTHER_SHELL;
    const snapshot = join(this.dataDirectory.resolve(), 'shell', `snapshot.${name}`);
    const snapshotTarget = `${snapshot}.tmp`;
    const failed = (problem: UserShellProblem): UserShellRead => ({ variables: null, commandShell: null, problem });
    if (reading.snapshot !== null) {
      try {
        await mkdir(dirname(snapshot), { recursive: true });
        await chmod(dirname(snapshot), 0o700);
      } catch (error) {
        this.logger.warn(`user_shell_read_failed: ${(error as Error).message}`);
        return failed({ shell: name, reason: 'failed' });
      }
    }
    const script = reading.snapshot === null ? PRINT_COMMAND : `builtin umask 077; ${reading.snapshot} && ${PRINT_COMMAND}`;
    const outcome = await this.run(path, reading.flags, script, snapshotTarget);
    if (outcome === 'timedOut') {
      this.logger.warn(`user_shell_read_failed: ${path} took longer than ${READ_TIMEOUT_MS} ms`);
      return failed({ shell: name, reason: 'timedOut', seconds: READ_TIMEOUT_MS / 1_000 });
    }
    const variables = this.parse(outcome);
    if (variables === null) {
      this.logger.warn(`user_shell_read_failed: ${path} printed no variables`);
      return failed({ shell: name, reason: 'failed' });
    }
    if (reading.snapshot === null) {
      return { variables, commandShell: null, problem: reading.plain ? null : { shell: name, reason: 'unsupported' } };
    }
    try {
      await chmod(snapshotTarget, 0o600);
      await rename(snapshotTarget, snapshot);
    } catch (error) {
      this.logger.warn(`user_shell_read_failed: ${(error as Error).message}`);
      return failed({ shell: name, reason: 'failed' });
    }
    return { variables, commandShell: { path, snapshot }, problem: null };
  }

  /**
   * What the shell printed up to the end of the variables, or all it printed before it closed; `'timedOut'` when it
   * ran too long, or an empty text when it could not start. Once it answers, the output is let go and the shell
   * finishes on its own.
   */
  private run(path: string, flags: string, script: string, snapshotTarget: string): Promise<string | 'timedOut'> {
    return new Promise((resolve) => {
      let output = '';
      let answered = false;
      const child = spawn(path, [flags, script], {
        stdio: ['ignore', 'pipe', 'ignore'],
        detached: true,
        env: {
          ...withoutServerVariables(process.env),
          [READ_VARIABLES.snapshot]: snapshotTarget,
          [READ_VARIABLES.node]: process.execPath,
          [READ_VARIABLES.print]: PRINT_VARIABLES,
        },
      });
      this.registry.register(child, { leadsGroup: true });
      const answer = (value: string) => {
        if (answered) {
          return;
        }
        answered = true;
        clearTimeout(timer);
        child.stdout?.destroy();
        resolve(value);
      };
      const timer = setTimeout(() => {
        void this.registry.terminate(child);
        answer('timedOut');
      }, READ_TIMEOUT_MS);
      child.stdout?.setEncoding('utf8');
      child.stdout?.on('data', (chunk: string) => {
        output += chunk;
        const start = output.indexOf(VARIABLES_START);
        if (start !== -1 && output.includes(VARIABLES_END, start)) {
          answer(output);
        }
      });
      child.on('error', (error) => {
        this.logger.warn(`user_shell_read_failed: ${error.message}`);
        answer('');
      });
      child.on('close', () => answer(output));
    });
  }

  /** The variables between the markers; `null` when none came. */
  private parse(output: string): Record<string, string> | null {
    const start = output.indexOf(VARIABLES_START);
    const end = output.indexOf(VARIABLES_END, start);
    if (start === -1 || end === -1) {
      return null;
    }
    try {
      const printed = JSON.parse(output.slice(start + VARIABLES_START.length, end)) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(printed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    } catch {
      return null;
    }
  }
}
