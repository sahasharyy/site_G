#!/bin/sh
set -e

if [ -z "$DATABASE_URL" ]; then
  echo "! DATABASE_URL is not set — the application cannot start." >&2
  exit 1
fi

# There is no default secret (D1): the application refuses to start without
# one. Refusing here says so before Node starts, in one line.
if [ -z "$ADMIN_SESSION_SECRET" ]; then
  echo "! ADMIN_SESSION_SECRET is not set — the application will not start without it." >&2
  echo "! Generate one: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"" >&2
  exit 1
fi

# Wait for PostgreSQL to accept connections. The schema itself is applied by the
# separate `migrate` service (see docker-compose.yml); this only avoids a crash
# loop when the database container is still starting up.
node -e '
const net = require("net");
const u = new URL(process.env.DATABASE_URL);
const host = u.hostname, port = Number(u.port) || 5432;
const deadline = Date.now() + 60000;
(function attempt() {
  const s = net.connect({ host, port });
  s.once("connect", () => { s.end(); console.log(`→ Database reachable at ${host}:${port}`); });
  s.once("error", () => {
    s.destroy();
    if (Date.now() > deadline) {
      console.error(`! Database at ${host}:${port} did not become reachable within 60s`);
      process.exit(1);
    }
    setTimeout(attempt, 1000);
  });
})();
'


exec "$@"
