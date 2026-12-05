import { Inject, Injectable, Logger } from '@nestjs/common';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { IUserPathSourcePort } from '../ports/user-path-source.port.js';
import type { IUserPathPort } from '../ports/user-path.port.js';


/** A missing agent CLI triggers a read at most this often. */
const STALE_AFTER_MS = 60_000;

@Injectable()
export class UserPathService implements IUserPathPort {
  private readonly logger = new Logger(UserPathService.name);
  private running?: Promise<void>;
  private lastRefresh = Number.NEGATIVE_INFINITY;

  constructor(@Inject(IUserPathSourcePort) private readonly source: IUserPathSourcePort) {}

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

  private async read(): Promise<void> {
    this.lastRefresh = Date.now();
    const user = await this.source.read();
    const separator = this.source.windows ? ';' : ':';
    const folders = [...this.pinned(), ...this.split(user, separator), ...this.split(process.env.PATH, separator), ...this.userBin()];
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
    this.logger.debug(`user_path_refreshed: folders=${merged.length} read=${user !== null}`);
  }

  /**
   * The app's own tools come first, so a different `node` or `git` on the user's `PATH` never replaces them.
   * `ARC_TOOLCHAIN_DIR` is set by the desktop app only.
   */
  private pinned(): string[] {
    const toolchain = process.env.ARC_TOOLCHAIN_DIR?.trim();
    return toolchain ? [join(toolchain, 'bin'), ...(this.source.windows ? [join(toolchain, 'git', 'cmd')] : [])] : [];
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
