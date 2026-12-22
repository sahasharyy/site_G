import type { Instrumentation } from "next";

/**
 * Startup checks (D1).
 *
 * `register()` runs once, before the server accepts a single request, which is
 * the only place a missing configuration can be turned into a refusal to start
 * rather than an error someone meets at an awkward moment.
 *
 * CLAUDE.md: "Застосунок не стартує без ADMIN_SESSION_SECRET. Запасних значень
 * у коді немає."
 *
 * Note the `process.exit`. Throwing from here is *not* enough: Next logs the
 * error, declines to prepare the server, and then leaves the process running,
 * answering 500 to everything. To a process manager that is a healthy service
 * and to a load balancer it is a backend that has started — which is exactly
 * the "it looked fine" failure this check exists to prevent. Exiting non-zero
 * is what makes a supervisor restart it, and an operator notice.
 */

export async function register() {
  // Only the Node.js server runtime; the check is meaningless in a browser
  // bundle and the module would not resolve there.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Building is not running. A build produces no sessions and needs no secret,
  // and requiring one would mean CI had to hold a production credential to
  // compile the site.
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { requireSessionSecret } = await import("./lib/admin-auth");

  try {
    requireSessionSecret();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // The sentence, on stderr, not buried in a stack trace: the operator needs
    // to know which variable and how to make one.
    console.error(`\n[startup] ${message}\n`);

    // Reached through globalThis rather than written as a literal
    // `process.exit(...)`: the bundler pattern-matches that spelling and
    // reports it as an error in the build output, because it is meaningless in
    // the runtimes it also compiles for. The guard above means this only ever
    // runs under Node, where exiting is exactly what should happen.
    (globalThis as unknown as { process: { exit(code: number): never } }).process.exit(1);
  }

  // The rate limits key on the caller's address; if that address can be chosen
  // by the caller, or is the same for everyone, the limits protect nothing.
  if (process.env.NODE_ENV === "production") {
    const { clientIpConfigProblem } = await import("./lib/rate-limit");
    const problem = clientIpConfigProblem();
    if (problem) console.error(`\n[startup] ${problem}\n`);

    const { meiliKeyProblem } = await import("./lib/search/key-check");
    const keyProblem = await meiliKeyProblem(process.env.MEILI_HOST, process.env.MEILI_API_KEY);
    if (keyProblem) console.error(`\n[startup] ${keyProblem}\n`);

    const { marketingConfigProblem } = await import("./lib/marketing/config");
    const marketingProblem = marketingConfigProblem();
    if (marketingProblem) console.error(`\n[startup] ${marketingProblem}\n`);

    const { mailConfigProblem } = await import("./lib/mail");
    const mailProblem = mailConfigProblem();
    if (mailProblem) console.error(`\n[startup] ${mailProblem}\n`);
  }

  // Monitoring must not stop the shop from opening — but a DSN that is set and
  // unreadable means errors silently go nowhere, so say so where it is seen.
  if (process.env.SENTRY_DSN) {
    const { parseDsn } = await import("./lib/observability/sentry");
    if (!parseDsn(process.env.SENTRY_DSN)) {
      console.error("\n[startup] SENTRY_DSN is set but is not a valid DSN — errors will not be reported.\n");
    }
  }
}

/**
 * Every server error — page, route handler, server action, proxy — passes
 * through here (E3). Reported to Sentry if `SENTRY_DSN` is set; a no-op if not.
 * Next has already logged it either way.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { captureException } = await import("./lib/observability/sentry");
  await captureException(error, {
    path: request.path,
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
    digest: (error as { digest?: string } | null)?.digest,
  });
};
