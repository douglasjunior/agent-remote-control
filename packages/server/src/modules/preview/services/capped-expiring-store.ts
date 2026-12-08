/**
 * Keyed values that each expire after their own lifetime, holding at most `capacity` of them: adding to a full store
 * drops the expired values first, then the oldest added.
 */
export class CappedExpiringStore<Value> {
  private readonly entries = new Map<string, { readonly value: Value; expiresAt: number }>();

  constructor(
    private readonly capacity: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  add(key: string, value: Value, ttlMs: number): void {
    const now = this.now();
    for (const [existing, entry] of this.entries) {
      if (now > entry.expiresAt) {
        this.entries.delete(existing);
      }
    }
    while (this.entries.size >= this.capacity) {
      this.entries.delete(this.entries.keys().next().value!);
    }
    this.entries.set(key, { value, expiresAt: now + ttlMs });
  }

  /** The value of `key` while it has not expired. */
  get(key: string): Value | undefined {
    const entry = this.entries.get(key);
    if (entry === undefined) {
      return undefined;
    }
    if (this.now() > entry.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  /** Like `get`, and the value is gone afterwards. */
  take(key: string): Value | undefined {
    const value = this.get(key);
    this.entries.delete(key);
    return value;
  }

  /** Makes `key` expire `ttlMs` from now. */
  renew(key: string, ttlMs: number): void {
    const entry = this.entries.get(key);
    if (entry !== undefined) {
      entry.expiresAt = this.now() + ttlMs;
    }
  }

  clear(): void {
    this.entries.clear();
  }
}
