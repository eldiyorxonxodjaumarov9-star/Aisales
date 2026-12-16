/**
 * In-memory login limiter (TZ stage 2: a shared store comes in 9A).
 * Counts failures per key in a sliding window; success clears the key.
 */
export class LoginLimiter {
  private readonly hits = new Map<string, number[]>()
  constructor(
    private readonly max = 5,
    private readonly windowMs = 15 * 60_000,
    private readonly now: () => number = Date.now,
  ) {}

  private recent(key: string) {
    const t = this.now()
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < this.windowMs)
    if (list.length) this.hits.set(key, list)
    else this.hits.delete(key)
    return list
  }

  /** Seconds until the key may try again, or 0 when allowed. */
  retryAfter(key: string): number {
    const list = this.recent(key)
    if (list.length < this.max) return 0
    return Math.ceil((list[0]! + this.windowMs - this.now()) / 1000)
  }

  fail(key: string) {
    const list = this.recent(key)
    list.push(this.now())
    this.hits.set(key, list)
  }

  reset(key: string) {
    this.hits.delete(key)
  }
}
