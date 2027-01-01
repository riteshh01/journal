interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Per-user in-memory TTL cache with in-flight request coalescing.
 * Every entry is strictly namespaced by userId and never shared across users.
 */
class UserScopedCache {
  private store = new Map<string, CacheEntry<any>>();
  private inFlight = new Map<string, Promise<any>>();

  private buildKey(userId: string, key: string): string {
    return `${userId}:${key}`;
  }

  get<T>(userId: string, key: string): T | undefined {
    const fullKey = this.buildKey(userId, key);
    const entry = this.store.get(fullKey);
    if (!entry) return undefined;

    if (Date.now() > entry.expiresAt) {
      this.store.delete(fullKey);
      return undefined;
    }

    return entry.value as T;
  }

  set<T>(userId: string, key: string, value: T, ttlMs: number): void {
    const fullKey = this.buildKey(userId, key);
    this.store.set(fullKey, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  async getOrLoad<T>(
    userId: string,
    key: string,
    ttlMs: number,
    loader: () => Promise<T>
  ): Promise<T> {
    const cached = this.get<T>(userId, key);
    if (cached !== undefined) {
      return cached;
    }

    const fullKey = this.buildKey(userId, key);
    const existing = this.inFlight.get(fullKey);
    if (existing) {
      return existing as Promise<T>;
    }

    const promise = loader()
      .then((value) => {
        this.set(userId, key, value, ttlMs);
        return value;
      })
      .finally(() => {
        this.inFlight.delete(fullKey);
      });

    this.inFlight.set(fullKey, promise);
    return promise;
  }

  invalidatePrefix(userId: string, prefix: string): void {
    const fullPrefix = this.buildKey(userId, prefix);
    for (const k of this.store.keys()) {
      if (k.startsWith(fullPrefix)) {
        this.store.delete(k);
      }
    }
    for (const k of this.inFlight.keys()) {
      if (k.startsWith(fullPrefix)) {
        this.inFlight.delete(k);
      }
    }
  }

  invalidateUser(userId: string): void {
    this.invalidatePrefix(userId, '');
  }
}

const globalForCache = globalThis as typeof globalThis & {
  __journalUserCache?: UserScopedCache;
};

export const userCache = globalForCache.__journalUserCache ?? new UserScopedCache();

if (process.env.NODE_ENV !== 'production') {
  globalForCache.__journalUserCache = userCache;
}
