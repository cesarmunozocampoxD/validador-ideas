// In-memory fixed-window limiter. Enough for a single instance; swap for Redis if the API scales out.
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(key: string): boolean {
    const time = this.now();
    if (this.hits.size > 10_000) this.prune(time);
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= time) {
      this.hits.set(key, { count: 1, resetAt: time + this.windowMs });
      return true;
    }
    if (entry.count >= this.limit) return false;
    entry.count += 1;
    return true;
  }

  private prune(time: number) {
    for (const [key, entry] of this.hits) if (entry.resetAt <= time) this.hits.delete(key);
  }
}
