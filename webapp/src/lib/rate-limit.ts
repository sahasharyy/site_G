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

  /** How many requests `key` has made in its current window. */
  used(key: string, now: number = Date.now()): number {
    const w = this.windows.get(key);
    return w && w.resetAt > now ? w.count : 0;
  }

  /** Gives `n` requests back to `key`'s current window. */
  refund(key: string, n: number, now: number = Date.now()): void {
    const w = this.windows.get(key);
    if (w && w.resetAt > now) w.count = Math.max(0, w.count - n);
  }

  /** Testing seam. */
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
 * Confirmation copies per recipient address: three an hour. The address is
 * whatever the form said, so without this anyone could have the shop mail a
 * stranger again and again (threat assessment). Over the limit the request is
 * still saved and the manager still told; only the copy is not sent.
 */
export const customerMailLimiter = new RateLimiter({ limit: 3, windowMs: 60 * 60_000 });

/**
 * Ten sign-in attempts that were not forgiven, then the address is refused (D1).
 *
 * Every attempt is counted before the password is even hashed; a successful
 * one then gives back its own attempt and that account's failures from that
 * address (loginSucceeded), so someone who mistypes their password twice and
 * then gets it right is not one slip away from being locked out of their own
 * admin panel. The window is fifteen minutes rather than one: a minute is no
 * obstacle at all to a script, and a person who has genuinely forgotten their
 * password is not helped by retrying in sixty seconds either.
 */
export const loginLimiter = new RateLimiter({ limit: 10, windowMs: 15 * 60_000 });

/** Failed sign-ins per address and account: what a success may forgive. */
const loginAccountFailures = new RateLimiter({ limit: Number.MAX_SAFE_INTEGER, windowMs: 15 * 60_000 });
const accountKey = (ip: string, username: string) => `${ip}\u0000${username}`;

/** Record a failed sign-in, after loginLimiter.check() has counted it. */
export function loginFailed(ip: string, username: string, now: number = Date.now()): void {
  loginAccountFailures.check(accountKey(ip, username), now);
}

/**
 * A successful sign-in forgives itself and the failures made **for the same
 * account** from this address — not the address's other failures. Clearing
 * the whole address, as this once did, let anyone with an account of their own
 * guess another's password without limit: nine guesses at the owner, one
 * sign-in as themselves, and again (penetration test of the deployment kit).
 */
export function loginSucceeded(ip: string, username: string, now: number = Date.now()): void {
  const key = accountKey(ip, username);
  loginLimiter.refund(ip, loginAccountFailures.used(key, now) + 1, now);
  loginAccountFailures.reset(key);
}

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
 * Default 1: one reverse proxy (nginx, a load balancer) in front of the app.
 * 0 when the app is exposed directly — docker-compose.yml sets that, because it
 * publishes the app's port as it is. With 0 the header is ignored entirely and
 * the address is the TCP peer's, written by peer-address.cjs.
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
export function clientIp(headers: Headers, trustedProxies: number = TRUSTED_PROXIES): string {
  // The TCP peer, as peer-address.cjs saw it. Always overwritten there, so a
  // client cannot choose it.
  const peer = headers.get(PEER_HEADER)?.trim() || null;

  if (trustedProxies > 0) {
    const hops = (headers.get("x-forwarded-for") ?? "")
      .split(",")
      .map((h) => h.trim())
      .filter(Boolean);
    // The entry our nearest trusted proxy wrote. If there are fewer hops than
    // proxies, no proxy of ours wrote one — fall back to the peer rather than
    // to anything the client chose.
    const index = hops.length - trustedProxies;
    if (index >= 0 && hops[index]) return hops[index];
  }

  // X-Real-IP is never read: with no proxy of ours to overwrite it, it is
  // whatever the client says — the security review rotated it and the login
  // limiter never fired.
  return peer ?? "unknown";
}

/**
 * The key a limit counts under, for an address from clientIp().
 *
 * An IPv4 address is one subscriber. An IPv6 subscriber is normally handed a
 * whole /64 and may use any address in it, so counting per address would give
 * one caller 2^64 fresh buckets. IPv6 is counted per /64 — which became a real
 * question once Caddy was moved onto the host network and real IPv6 addresses
 * reached the app (load test of the deployment kit). Anything that does not
 * parse is counted as given.
 */
export function limitKey(ip: string): string {
  const address = ip.split("%")[0];
  if (!address.includes(":")) return address;
  const mapped = address.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
  if (mapped) return mapped[1];
  if (address.includes(".")) return address;
  const halves = address.toLowerCase().split("::");
  if (halves.length > 2) return address;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return address;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return address;
  return `${groups.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16)).join(":")}::/64`;
}

/** Set by peer-address.cjs on every request; see that file. */
export const PEER_HEADER = "x-geberit-peer";

/** For the startup check: is the address the limiter keys on trustworthy? */
export function clientIpConfigProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const preloaded = (globalThis as { __geberitPeerAddress?: boolean }).__geberitPeerAddress === true;
  if (env.TRUSTED_PROXY_COUNT === undefined) {
    return "TRUSTED_PROXY_COUNT is not set. It decides which address the login and request-form limits key on: the number of reverse proxies in front of the app, 0 if it is exposed directly. Assuming 1 — wrong, and spoofable, if nothing sits in front.";
  }
  if ((Number.parseInt(env.TRUSTED_PROXY_COUNT, 10) || 0) === 0 && !preloaded) {
    return "TRUSTED_PROXY_COUNT=0 but peer-address.cjs is not loaded (start with `node -r ./peer-address.cjs server.js`). Without it every caller shares one rate-limit bucket, and ten wrong passwords from anyone lock everyone out.";
  }
  return null;
}
