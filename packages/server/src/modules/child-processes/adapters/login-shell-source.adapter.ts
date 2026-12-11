import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';
import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, rename } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import type { IChildProcessRegistryPort } from '../ports/child-process-registry.port.js';
import type { IUserShellSourcePort, UserShellRead } from '../ports/user-shell-source.port.js';
import { withoutServerVariables } from '../utils/server-variables.util.js';


const READ_TIMEOUT_MS = 10_000;

/** More than any environment prints; past it, a startup file that keeps printing fails the read. */
const MAX_OUTPUT_CHARS = 4 * 1024 * 1024;

/**
 * The script, the file and the marker token of the read travel as variables named with this prefix, so no path is
 * quoted into a command line of any shell; the printed variables leave them out.
 */
const READ_PREFIX = 'ARC_SHELL_';
const READ_VARIABLES = {
  snapshot: `${READ_PREFIX}SNAPSHOT`,
  node: `${READ_PREFIX}NODE`,
  print: `${READ_PREFIX}PRINT`,
  token: `${READ_PREFIX}TOKEN`,
} as const;

/**
 * Enclose the printed variables, since startup files, and logout files after them, may print text of their own. They
 * hold a token new on each read, and the script builds them from it, so neither appears in the environment a startup
 * file could print.
 */
const markersOf = (token: string) => ({ start: `${token}:start`, end: `${token}:end` });

const PRINT_VARIABLES = [
  `const token = process.env[${JSON.stringify(READ_VARIABLES.token)}];`,
  `const variables = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith(${JSON.stringify(READ_PREFIX)})));`,
  'process.stdout.write("\\n" + token + ":start" + JSON.stringify(variables) + token + ":end\\n");',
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
  /** A POSIX `sh`, as in a container: it has no functions of its own, so having no snapshot is no problem. */
  readonly withoutFunctions?: true;
};

/** A csh accepts `-l` only alone, and reads its `.cshrc` or `.tcshrc` with `-c` too. */
const SHELLS: ReadonlyMap<string, ShellReading> = new Map([
  ['zsh', { flags: '-ilc', snapshot: ZSH_SNAPSHOT }],
  ['bash', { flags: '-ilc', snapshot: BASH_SNAPSHOT }],
  ['sh', { flags: '-ilc', snapshot: null, withoutFunctions: true }],
  ['dash', { flags: '-ilc', snapshot: null, withoutFunctions: true }],
  ['csh', { flags: '-c', snapshot: null }],
  ['tcsh', { flags: '-c', snapshot: null }],
]);
const OTHER_SHELL: ShellReading = { flags: '-ilc', snapshot: null };

/** What the shell printed up to the end of the variables, or all it printed before it closed. */
type ShellOutput = { readonly kind: 'printed'; readonly text: string } | { readonly kind: 'timedOut' } | { readonly kind: 'tooLong' };

/**
 * Runs the user's login shell, which reads the same startup files a terminal does, and takes what it exports, printed
 * by Node.js as JSON; the shell starts without the server's own variables, so no secret of the server reaches its
 * startup files. For zsh and bash it also writes its functions and aliases to `DATA_DIR/shell/snapshot.<shell>` (the
 * folder `0700`, the file `0600`), replaced whole once the read ends well. Stdin is closed, because an interactive
 * startup file that reads the terminal would wait forever. The read ends once the variables are printed, since a
 * program a startup file leaves in the background keeps the output open after the shell exits. The shell is started
 * here rather than through `IChildSpawnerPort`, whose command lines and environments come from this read; it is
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
    const reading = SHELLS.get(name) ?? OTHER_SHELL;
    const snapshot = join(this.dataDirectory.resolve(), 'shell', `snapshot.${name}`);
    const failed = (problem: UserShellProblem): UserShellRead => ({ variables: null, commandShell: null, problem });
    if (reading.snapshot !== null && !await this.prepareFolder(dirname(snapshot))) {
      return failed({ shell: name, reason: 'failed' });
    }
    const script = reading.snapshot === null ? PRINT_COMMAND : `builtin umask 077; ${reading.snapshot} && ${PRINT_COMMAND}`;
    const token = randomUUID();
    const output = await this.run(path, reading.flags, script, { snapshotTarget: `${snapshot}.tmp`, token });
    if (output.kind === 'timedOut') {
      this.logger.warn(`user_shell_read_failed: ${path} took longer than ${READ_TIMEOUT_MS} ms`);
      return failed({ shell: name, reason: 'timedOut', seconds: READ_TIMEOUT_MS / 1_000 });
    }
    if (output.kind === 'tooLong') {
      this.logger.warn(`user_shell_read_failed: ${path} printed more than ${MAX_OUTPUT_CHARS} characters`);
      return failed({ shell: name, reason: 'failed' });
    }
    const variables = this.parse(output.text, token);
    if (variables === null) {
      this.logger.warn(`user_shell_read_failed: ${path} printed no variables`);
      return failed({ shell: name, reason: 'failed' });
    }
    if (reading.snapshot === null) {
      return { variables, commandShell: null, problem: reading.withoutFunctions ? null : { shell: name, reason: 'unsupported' } };
    }
    if (!await this.install(`${snapshot}.tmp`, snapshot)) {
      return failed({ shell: name, reason: 'failed' });
    }
    return { variables, commandShell: { path, snapshot }, problem: null };
  }

  /** Makes the snapshot folder, private to the user. */
  private async prepareFolder(folder: string): Promise<boolean> {
    try {
      await mkdir(folder, { recursive: true });
      await chmod(folder, 0o700);
      return true;
    } catch (error) {
      this.logger.warn(`user_shell_read_failed: ${(error as Error).message}`);
      return false;
    }
  }

  /** Puts the written snapshot in place of the last one, private to the user. */
  private async install(written: string, snapshot: string): Promise<boolean> {
    try {
      await chmod(written, 0o600);
      await rename(written, snapshot);
      return true;
    } catch (error) {
      this.logger.warn(`user_shell_read_failed: ${(error as Error).message}`);
      return false;
    }
  }

  /** Once it answers, the output is let go and the shell finishes on its own; past its time or its output, it ends. */
  private run(path: string, flags: string, script: string, read: { readonly snapshotTarget: string; readonly token: string }): Promise<ShellOutput> {
    const { start, end } = markersOf(read.token);
    return new Promise((resolve) => {
      let text = '';
      let answered = false;
      let startAt = -1;
      const child = spawn(path, [flags, script], {
        stdio: ['ignore', 'pipe', 'ignore'],
        detached: true,
        env: {
          ...withoutServerVariables(process.env),
          [READ_VARIABLES.snapshot]: read.snapshotTarget,
          [READ_VARIABLES.node]: process.execPath,
          [READ_VARIABLES.print]: PRINT_VARIABLES,
          [READ_VARIABLES.token]: read.token,
        },
      });
      this.registry.register(child, { leadsGroup: true });
      const answer = (output: ShellOutput) => {
        if (answered) {
          return;
        }
        answered = true;
        clearTimeout(timer);
        child.stdout?.destroy();
        resolve(output);
      };
      const stop = (output: ShellOutput) => {
        void this.registry.terminate(child);
        answer(output);
      };
      const timer = setTimeout(() => stop({ kind: 'timedOut' }), READ_TIMEOUT_MS);
      child.stdout?.setEncoding('utf8');
      child.stdout?.on('data', (chunk: string) => {
        if (answered) {
          return;
        }
        const searchFrom = Math.max(0, text.length - start.length);
        text += chunk;
        if (text.length > MAX_OUTPUT_CHARS) {
          stop({ kind: 'tooLong' });
          return;
        }
        if (startAt === -1) {
          startAt = text.indexOf(start, searchFrom);
        }
        if (startAt !== -1 && text.includes(end, Math.max(startAt, searchFrom - end.length))) {
          answer({ kind: 'printed', text });
        }
      });
      child.on('error', (error) => {
        this.logger.warn(`user_shell_read_failed: ${error.message}`);
        answer({ kind: 'printed', text: '' });
      });
      child.on('close', () => answer({ kind: 'printed', text }));
    });
  }

  /** The variables between the markers of `token`; `null` when none came. */
  private parse(text: string, token: string): Record<string, string> | null {
    const { start, end } = markersOf(token);
    const startAt = text.indexOf(start);
    const endAt = text.indexOf(end, startAt);
    if (startAt === -1 || endAt === -1) {
      return null;
    }
    try {
      const printed = JSON.parse(text.slice(startAt + start.length, endAt)) as Record<string, unknown>;
      return Object.fromEntries(Object.entries(printed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    } catch {
      return null;
    }
  }
}
