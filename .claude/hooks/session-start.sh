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

# Create the SQLite schema and load seed data (both idempotent).
npx prisma migrate deploy
npx prisma db seed
