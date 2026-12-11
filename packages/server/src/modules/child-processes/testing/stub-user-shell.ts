import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';

import type { CommandShell, IUserShellSourcePort, UserShellRead } from '../ports/user-shell-source.port.js';
import type { IUserShellPort } from '../ports/user-shell.port.js';


export class StubUserShell implements IUserShellPort {
  refreshes = 0;
  staleRefreshes = 0;
  settles = 0;
  failure?: Error;
  /** Holds `settled()` until the spec lets it go. */
  pending?: Promise<void>;

  constructor(
    public shellVariables: Readonly<Record<string, string>> = {},
    public shell: CommandShell | null = null,
    public shellProblem: UserShellProblem | null = null,
  ) {}

  refresh(): Promise<void> {
    this.refreshes += 1;
    return this.failure ? Promise.reject(this.failure) : Promise.resolve();
  }

  settled(): Promise<void> {
    this.settles += 1;
    return this.pending ?? Promise.resolve();
  }

  refreshStale(): void {
    this.staleRefreshes += 1;
  }

  environment(): NodeJS.ProcessEnv {
    return { ...this.shellVariables, ...process.env };
  }

  commandShell(): CommandShell | null {
    return this.shell;
  }

  problem(): UserShellProblem | null {
    return this.shellProblem;
  }

  private readonly listeners = new Set<() => void>();

  onRead(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Plays a read that ended with `problem`. */
  read(problem: UserShellProblem | null): void {
    this.shellProblem = problem;
    this.listeners.forEach(listener => listener());
  }
}

/** Answers each read with the next one given, or the last one; `release` holds the read until the spec lets it go. */
export class StubUserShellSource implements IUserShellSourcePort {
  reads = 0;
  release?: Promise<void>;

  constructor(private readonly answers: readonly UserShellRead[], readonly windows = false) {}

  async read(): Promise<UserShellRead> {
    const answer = this.answers[Math.min(this.reads, this.answers.length - 1)];
    this.reads += 1;
    await this.release;
    return answer;
  }
}

/** A read that found `PATH`, and nothing else unless `read` says. */
export function shellRead(path: string | null, read: Partial<UserShellRead> = {}): UserShellRead {
  return { variables: path === null ? null : { PATH: path }, commandShell: null, problem: null, ...read };
}
