/**
 * Rate limiting for the two public entry points that cost something when abused:
 * the request form (C5) and the admin login (D1).
 *
 * The request form sends mail to a manager's inbox. Without a limit it is a
 * spam relay pointed at the one person the site exists to reach — the roadmap
 * names this specifically. The login form protects a password.
 *
 * A fixed window rather than a token bucket, because the rule is stated as a
 * count per interval ("six requests a minute from one IP is blocked") and a
 * fixed window is the thing that sentence describes. Counters live in memory:
 * this is a single-instance deployment, and a limiter that needs Redis to work
 * at all would be a limiter that is off whenever Redis is. Behind more than one
 * instance the limit becomes per-instance — noted here rather than discovered
 * later.
 */

export interface RateLimitResult {
  allowed: boolean;
  /** Requests still available in the current window. */
  remaining: number;
  /** When the current window ends, as epoch milliseconds. */
  resetAt: number;
}

interface Window {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  /** How many requests are allowed inside one window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export class RateLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(private readonly options: RateLimitOptions) {}

  /**
   * Count one request against `key` and say whether it is allowed.
   *
   * `now` is injectable so the tests can cross a window boundary without
   * sleeping for a minute.
   */
  check(key: string, now: number = Date.now()): RateLimitResult {
    this.sweep(now);
    const existing = this.windows.get(key);

    if (!existing || existing.resetAt <= now) {
      const resetAt = now + this.options.windowMs;
      this.windows.set(key, { count: 1, resetAt });
      return { allowed: true, remaining: this.options.limit - 1, resetAt };
    }

    existing.count += 1;
    const allowed = existing.count <= this.options.limit;
    return {
      allowed,
      remaining: Math.max(0, this.options.limit - existing.count),
      resetAt: existing.resetAt,
    };
  }

  /** Drop expired windows so the map cannot grow without bound. */
  private sweep(now: number): void {
    if (this.windows.size < 1000) return;
    for (const [key, w] of this.windows) {
      if (w.resetAt <= now) this.windows.delete(key);
    }
  }

  /** Testing seam; also used when an admin session is established. */
  reset(key: string): void {
    this.windows.delete(key);
  }
}

/**
 * Five a minute, so the sixth inside a minute is refused — the roadmap's rule
 * stated as it is written.
 */
export const requestFormLimiter = new RateLimiter({ limit: 5, windowMs: 60_000 });

/**
 * Ten failed sign-ins, then the address is refused (D1).
 *
 * Only **failures** are counted, and a success clears the counter, so someone
 * who mistypes their password twice and then gets it right is not one slip away
 * from being locked out of their own admin panel. The window is fifteen minutes
 * rather than one: a minute is no obstacle at all to a script, and a person who
 * has genuinely forgotten their password is not helped by retrying in sixty
 * seconds either.
 */
export const loginLimiter = new RateLimiter({ limit: 10, windowMs: 15 * 60_000 });

/**
 * How many reverse proxies of our own sit in front of the app.
 *
 * This matters more than it looks. `x-forwarded-for` is a list that each proxy
 * *appends* to, so entries on the left came from further away and the right-most
 * entry is the one our own nearest proxy observed. A client can send the header
 * pre-filled — nothing stops them — so taking the **left-most** entry, which is
 * the usual advice for "the real client IP", hands the rate limiter's key to the
 * caller: a spammer sets a different fake address on every request and the limit
 * never fires. Counting from the right skips exactly the entries our own
 * infrastructure wrote and lands on the address the client could not choose.
 *
 * Default 1: one reverse proxy (nginx, a load balancer) in front of the app,
 * which is how this is deployed. Set to 0 only when the app is exposed directly,
 * where there is no proxy to have written anything and no trustworthy address in
 * the header at all.
 */
const TRUSTED_PROXIES = Number.parseInt(process.env.TRUSTED_PROXY_COUNT ?? "1", 10) || 0;

/**
 * A rate-limiting key for the caller — their IP where one can be established.
 *
 * Returns `"unknown"` when it cannot be, and that is deliberate: every caller
 * without a usable address shares one bucket, so an attacker who strips the
 * header does not escape the limit, they join a queue with everyone else who
 * did. Silently allowing them would be the wrong way round.
 */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded && TRUSTED_PROXIES > 0) {
    const hops = forwarded
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean);
    // The entry our nearest trusted proxy wrote. If the client sent fewer hops
    // than we expect, the index falls off the left end and there is nothing
    // trustworthy here — which is the honest answer, not an excuse to take one
    // the client chose.
    const index = hops.length - TRUSTED_PROXIES;
    if (index >= 0 && hops[index]) return hops[index];
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
