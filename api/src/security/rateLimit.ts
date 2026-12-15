type Bucket = { count: number; resetAt: number }

export type RateLimitResult = {
  allowed: boolean
  remaining: number
  retryAfterSec: number
}

export class MemoryRateLimiter {
  private readonly buckets = new Map<string, Bucket>()

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  check(key: string, now = Date.now()): RateLimitResult {
    const current = this.buckets.get(key)
    if (!current || current.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + this.windowMs })
      return { allowed: true, remaining: this.limit - 1, retryAfterSec: Math.ceil(this.windowMs / 1000) }
    }
    if (current.count >= this.limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
      }
    }
    current.count += 1
    return {
      allowed: true,
      remaining: Math.max(0, this.limit - current.count),
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    }
  }

  reset(key: string) {
    this.buckets.delete(key)
  }

  clear() {
    this.buckets.clear()
  }
}
