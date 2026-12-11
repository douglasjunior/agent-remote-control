import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { type CommandShell, IUserShellSourcePort } from '../ports/user-shell-source.port.js';
import type { IUserShellPort } from '../ports/user-shell.port.js';
import { withoutLauncherVariables } from '../utils/server-variables.util.js';


/** A missing agent CLI triggers a read at most this often. */
const STALE_AFTER_MS = 60_000;

/** What a shell sets about itself, true of the shell that was read and of no process the server starts. */
const SHELL_OWN_VARIABLES: ReadonlySet<string> = new Set(['PATH', 'SHLVL', '_', 'PWD', 'OLDPWD']);

@Injectable()
export class UserShellService implements IUserShellPort {
  private readonly logger = new Logger(UserShellService.name);
  private running?: Promise<void>;
  private lastRefresh = Number.NEGATIVE_INFINITY;
  private shellVariables: Readonly<Record<string, string>> = {};
  private shell: CommandShell | null = null;
  private lastProblem: UserShellProblem | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(@Inject(IUserShellSourcePort) private readonly source: IUserShellSourcePort) {}

  refresh(): Promise<void> {
    this.running ??= this.read().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  async settled(): Promise<void> {
    await this.running?.catch(() => undefined);
  }

  refreshStale(): void {
    if (Date.now() - this.lastRefresh >= STALE_AFTER_MS) {
      void this.refresh();
    }
  }

  environment(): NodeJS.ProcessEnv {
    return { ...this.shellVariables, ...withoutLauncherVariables(process.env) };
  }

  commandShell(): CommandShell | null {
    return this.shell;
  }

  problem(): UserShellProblem | null {
    return this.lastProblem;
  }

  onRead(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private async read(): Promise<void> {
    this.lastRefresh = Date.now();
    const { variables, commandShell, problem } = await this.source.read();
    this.mergePath(variables?.PATH ?? null);
    if (variables !== null) {
      this.shellVariables = Object.fromEntries(Object.entries(variables).filter(([name]) => !SHELL_OWN_VARIABLES.has(name)));
      this.shell = commandShell;
    }
    if (variables !== null || this.shell === null) {
      this.lastProblem = problem;
    }
    if (problem !== null) {
      this.logger.warn(`user_shell_problem: shell=${problem.shell} reason=${problem.reason}`);
    }
    this.logger.debug(`user_shell_read: variables=${variables === null ? 'none' : Object.keys(this.shellVariables).length} functions=${this.shell !== null}`);
    this.listeners.forEach(listener => listener());
  }

  private mergePath(user: string | null): void {
    const separator = this.source.windows ? ';' : ':';
    const folders = [...this.split(user, separator), ...this.split(process.env.PATH, separator), ...this.userBin()];
    const seen = new Set<string>();
    const merged = folders.filter((folder) => {
      const key = this.key(folder);
      if (seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
    process.env.PATH = merged.join(separator);
  }

  /**
   * The native Claude Code installer (`claude.exe` on Windows too) and the Cursor and Antigravity scripts install into
   * `~/.local/bin`, which neither a login shell nor the Windows `PATH` always lists. It comes last, so a CLI the user put
   * earlier on the `PATH` still wins.
   */
  private userBin(): string[] {
    return [join(homedir(), '.local', 'bin')];
  }

  private split(path: string | null | undefined, separator: string): string[] {
    return (path ?? '').split(separator).map(folder => folder.trim()).filter(Boolean);
  }

  /** Windows compares folders case-insensitively and without the trailing slash. */
  private key(folder: string): string {
    return this.source.windows ? folder.replace(/[\\/]+$/, '').toLowerCase() : folder;
  }
}
