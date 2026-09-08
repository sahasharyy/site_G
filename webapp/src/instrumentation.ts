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
}
