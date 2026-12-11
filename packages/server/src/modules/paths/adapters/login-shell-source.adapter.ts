import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';
import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { mkdir, rename } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import type { IUserShellSourcePort, UserShellRead } from '../ports/user-shell-source.port.js';
import { DataDirectoryService } from '../services/data-directory.service.js';


/** An interactive shell ignores `SIGTERM`, so a shell still running after this is killed with `SIGKILL`. */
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
 * The shells whose functions and aliases the server loads before a command line: what writes them to the snapshot,
 * skipping the functions whose name starts with `_` (completion), which a command never calls. Bash expands aliases
 * outside an interactive shell only once told to.
 */
const SNAPSHOT_SCRIPTS: Readonly<Record<string, string>> = {
  zsh: `{ builtin alias -L; for f in \${(k)functions}; do [[ $f == _* ]] || builtin typeset -f -- "$f"; done; } >| "$${READ_VARIABLES.snapshot}"`,
  bash: `{ builtin echo 'shopt -s expand_aliases'; builtin alias -p; for f in $(compgen -A function); do case "$f" in _*) ;; *) builtin declare -f -- "$f" ;; esac; done; } > "$${READ_VARIABLES.snapshot}"`,
};

/** POSIX shells with no functions of their own to load, as in a container. */
const PLAIN_SHELLS: ReadonlySet<string> = new Set(['sh', 'dash']);

/**
 * Runs the user's login shell (`$SHELL -ilc`), which reads the same startup files a terminal does, and takes what it
 * exports, printed by Node.js as JSON. For zsh and bash it also writes its functions and aliases to
 * `DATA_DIR/shell/snapshot.<shell>`, replaced whole once the read ends well. Stdin is closed, because an interactive
 * startup file that reads the terminal would wait forever. The read ends once the variables are printed, since a
 * program a startup file leaves in the background keeps the output open after the shell exits.
 */
@Injectable()
export class LoginShellSourceAdapter implements IUserShellSourcePort {
  readonly windows = false;
  private readonly logger = new Logger(LoginShellSourceAdapter.name);

  constructor(private readonly dataDirectory: DataDirectoryService) {}

  async read(): Promise<UserShellRead> {
    const path = process.env.SHELL?.trim() || '/bin/sh';
    const name = basename(path);
    const snapshotScript = SNAPSHOT_SCRIPTS[name];
    const snapshot = join(this.dataDirectory.resolve(), 'shell', `snapshot.${name}`);
    const failed = (problem: UserShellProblem): UserShellRead => ({ variables: null, commandShell: null, problem });
    if (snapshotScript !== undefined) {
      try {
        await mkdir(dirname(snapshot), { recursive: true });
      } catch (error) {
        this.logger.warn(`user_shell_read_failed: ${(error as Error).message}`);
        return failed({ shell: name, reason: 'failed' });
      }
    }
    const outcome = await this.run(path, snapshotScript === undefined ? PRINT_COMMAND : `${snapshotScript} && ${PRINT_COMMAND}`, `${snapshot}.tmp`);
    if (outcome === 'timedOut') {
      this.logger.warn(`user_shell_read_failed: ${path} took longer than ${READ_TIMEOUT_MS} ms`);
      return failed({ shell: name, reason: 'timedOut', seconds: READ_TIMEOUT_MS / 1_000 });
    }
    const variables = this.parse(outcome);
    if (variables === null) {
      this.logger.warn(`user_shell_read_failed: ${path} printed no variables`);
      return failed({ shell: name, reason: 'failed' });
    }
    if (snapshotScript === undefined) {
      return { variables, commandShell: null, problem: PLAIN_SHELLS.has(name) ? null : { shell: name, reason: 'unsupported' } };
    }
    try {
      await rename(`${snapshot}.tmp`, snapshot);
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
  private run(path: string, script: string, snapshot: string): Promise<string | 'timedOut'> {
    return new Promise((resolve) => {
      let output = '';
      let answered = false;
      const child = spawn(path, ['-ilc', script], {
        stdio: ['ignore', 'pipe', 'ignore'],
        env: { ...process.env, [READ_VARIABLES.snapshot]: snapshot, [READ_VARIABLES.node]: process.execPath, [READ_VARIABLES.print]: PRINT_VARIABLES },
      });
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
        child.kill('SIGKILL');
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
