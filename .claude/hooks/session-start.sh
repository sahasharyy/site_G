#!/bin/bash
# Boots the Geberit Store webapp so tests, linters and the dev server work in
# Claude Code on the web (fresh container each session). Idempotent.
set -euo pipefail

# Only needed in the remote (web) environment; local machines set up manually.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

APP_DIR="$CLAUDE_PROJECT_DIR/webapp"
cd "$APP_DIR"

# .env is git-ignored (holds the admin secret); seed it from the example on a fresh clone.
if [ ! -f .env ]; then
  cp .env.example .env
fi

# Install deps (postinstall runs `prisma generate`). npm install is cache-friendly.
npm install

# PostgreSQL is required — the app has no embedded database. Start the cluster
# that ships with the image and make sure the role/database from .env exist.
if command -v pg_ctlcluster >/dev/null 2>&1; then
  sudo -n pg_ctlcluster 16 main start 2>/dev/null || true
  sudo -n -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='geberit'" 2>/dev/null | grep -q 1 \
    || sudo -n -u postgres psql -c "CREATE ROLE geberit LOGIN PASSWORD 'geberit' CREATEDB;" >/dev/null
  sudo -n -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='geberit'" 2>/dev/null | grep -q 1 \
    || sudo -n -u postgres psql -c "CREATE DATABASE geberit OWNER geberit;" >/dev/null
fi

# Apply the schema and load seed data (both idempotent).
npx prisma migrate deploy
npx prisma db seed

# Meilisearch. The test suite and the storefront both need it; without one the
# search tests cannot run. Downloaded once per container and left running.
# Non-fatal: a session without search is still useful for everything else.
MEILI_BIN="$HOME/.cache/meilisearch"
if ! curl -fsS http://127.0.0.1:7700/health >/dev/null 2>&1; then
  if [ ! -x "$MEILI_BIN" ]; then
    mkdir -p "$(dirname "$MEILI_BIN")"
    curl -fsSL -o "$MEILI_BIN" \
      https://github.com/meilisearch/meilisearch/releases/download/v1.22.0/meilisearch-linux-amd64 \
      && chmod +x "$MEILI_BIN" || echo "! Could not fetch Meilisearch; search tests will not run." >&2
  fi
  if [ -x "$MEILI_BIN" ]; then
    mkdir -p "$HOME/.cache/meili-data"
    nohup "$MEILI_BIN" --db-path "$HOME/.cache/meili-data/data.ms" \
      --http-addr 127.0.0.1:7700 --master-key "${MEILI_API_KEY:-devMasterKeyForLocalTestingOnly123}" \
      --no-analytics > "$HOME/.cache/meili.log" 2>&1 &
  fi
fi
