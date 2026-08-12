#!/bin/sh
set -e

# DATABASE_URL looks like "file:/data/app.db" — strip the scheme to get the path.
DB_PATH="$(printf '%s' "${DATABASE_URL:-file:/data/app.db}" | sed 's|^file:||')"
DB_DIR="$(dirname "$DB_PATH")"

mkdir -p "$DB_DIR"

# First start on an empty volume: install the migrated + seeded database that
# was baked into the image. Existing data is never overwritten.
if [ ! -f "$DB_PATH" ]; then
  echo "→ Initialising database at $DB_PATH from the bundled seed"
  cp /app/template.db "$DB_PATH"
else
  echo "→ Using existing database at $DB_PATH"
fi

if [ -z "$ADMIN_SESSION_SECRET" ]; then
  echo "! ADMIN_SESSION_SECRET is not set — admin sessions use an insecure default." >&2
  echo "! Set it before exposing this container." >&2
fi

exec "$@"
