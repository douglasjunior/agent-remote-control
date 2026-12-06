import type { IUserPathSourcePort } from '../ports/user-path-source.port.js';
import type { IUserPathPort } from '../ports/user-path.port.js';


export class StubUserPath implements IUserPathPort {
  refreshes = 0;
  staleRefreshes = 0;
  failure?: Error;

  refresh(): Promise<void> {
    this.refreshes += 1;
    return this.failure ? Promise.reject(this.failure) : Promise.resolve();
  }

  settles = 0;

  settled(): Promise<void> {
    this.settles += 1;
    return Promise.resolve();
  }

  refreshStale(): void {
    this.staleRefreshes += 1;
  }
}

/** Answers each read with the next value given, or the last one; `release` holds the read until the spec lets it go. */
export class StubUserPathSource implements IUserPathSourcePort {
  reads = 0;
  release?: Promise<void>;

  constructor(private readonly values: readonly (string | null)[], readonly windows = false) {}

  async read(): Promise<string | null> {
    const value = this.values[Math.min(this.reads, this.values.length - 1)];
    this.reads += 1;
    await this.release;
    return value;
  }
}
