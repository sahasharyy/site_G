# ── builder ───────────────────────────────────────────────────────────────────
# openssl is required by the Prisma CLI (engine download + schema engine).
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Dependencies first so this layer caches across source changes.
# (package.json's postinstall runs `prisma generate`.)
#
# Note: `npm ci` here must install devDependencies — the Prisma CLI lives there,
# and both `prisma generate` below and the migrator stage need it. Do not add
# --omit=dev; NODE_ENV is deliberately left unset until after this line.
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
RUN npm ci

COPY . .
RUN npx prisma generate
RUN npm run build

# ── migrator ──────────────────────────────────────────────────────────────────
# One-shot image that applies migrations and loads seed data against the
# PostgreSQL instance in DATABASE_URL. Kept separate from the runner: the
# Prisma CLI and its engines weigh ~250 MB and have no business in production.
#   docker compose run --rm migrate
FROM builder AS migrator
ENV NODE_ENV=production
# The reindex is part of bringing external state in line with the code. On a
# fresh deployment there is no search index until something builds one, and
# the catalogue page answered 500 until the first import — found the first
# time CI ran the image against empty services. It also repairs a search
# service that lost its data. Safe to repeat: built aside, swapped in.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && npm run reindex"]

# ── backup ────────────────────────────────────────────────────────────────────
# One-shot image for `npm run backup:db`: dump, test-restore, encrypt, send off
# the server. Debian bookworm ships the PostgreSQL 15 client, which cannot dump
# a 16 server, so the 16 client comes from the PostgreSQL project's own apt
# repository (the security review's version check refuses a mismatch anyway).
#   docker compose run --rm backup
FROM builder AS backup
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-common curl gnupg \
    && /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y \
    && apt-get install -y --no-install-recommends postgresql-client-16 \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production PG_BIN_DIR=/usr/lib/postgresql/16/bin BACKUP_DIR=/app/var/backups
CMD ["npm", "run", "backup:db"]

# ── runner ────────────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs

# Runtime state — staged imports, local media, the dev mail inbox — lives in
# /app/var. WORKDIR made /app as root and the COPYs below change ownership of
# what they copy, not of /app, so without this the server could not create
# the directory: every import upload failed with EACCES. Found by running the
# standalone bundle as uid 1001 in a root-owned /app.
RUN mkdir -p /app/var && chown nextjs:nodejs /app/var

# Standalone bundle: minimal server.js plus only the traced node_modules.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --chown=nextjs:nodejs docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
# Writes the TCP peer's address into a header Next passes on; the rate limits
# need an address a client cannot choose (see peer-address.cjs).
COPY --chown=nextjs:nodejs peer-address.cjs ./peer-address.cjs
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

USER nextjs
EXPOSE 3000

ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["node", "-r", "./peer-address.cjs", "server.js"]
