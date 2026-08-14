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
