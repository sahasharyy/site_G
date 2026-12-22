#!/usr/bin/env bash
# Puts the Geberit store on a fresh Ubuntu 24.04 / Debian 12 server, or
# updates one already set up. Safe to run again: every step checks first.
#
#   sudo DOMAIN=shop.example.com MANAGER_EMAIL=sales@example.com deploy/install.sh
#
# First run: installs Docker, the firewall and automatic security updates,
# writes .env with fresh secrets, builds, migrates, starts, and prints the
# owner's password once. Later runs (after `git pull`): back up, rebuild,
# migrate, restart.
#
#   --no-system   skip the server-wide part (packages, firewall, timers):
#                 for a machine that is already prepared, or a rehearsal.
#   --no-build    use the images already on this machine (built elsewhere and
#                 loaded with `docker load`, or by an earlier run) instead of
#                 building: for a server too small to build on.
#
# See deploy/README.md for the whole procedure.
set -euo pipefail

SYSTEM=1
BUILD=1
for arg in "$@"; do
  case "$arg" in
    --no-system) SYSTEM=0 ;;
    --no-build) BUILD=0 ;;
    -h|--help) sed -n '2,19p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
ENV_FILE="$APP_DIR/.env"

say()  { printf '\n\033[1m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[33m!   %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[31mx   %s\033[0m\n' "$*" >&2; exit 1; }
secret() { openssl rand -hex "${1:-32}"; }

# Reads one variable from .env without sourcing it (sourcing would execute it).
env_get() {
  [ -f "$ENV_FILE" ] || return 0
  sed -n "s/^$1=\"\{0,1\}\([^\"]*\)\"\{0,1\}\$/\1/p" "$ENV_FILE" | tail -n 1
}
env_set() {
  local name="$1" value="$2" tmp
  tmp="$(mktemp "$ENV_FILE.XXXXXX")"
  grep -v "^$name=" "$ENV_FILE" > "$tmp" || true
  printf '%s="%s"\n' "$name" "$value" >> "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$ENV_FILE"
}

[ "$(id -u)" -eq 0 ] || die "Run as root (sudo)."

# ── 1. The server ────────────────────────────────────────────────────────────
if [ "$SYSTEM" -eq 1 ]; then
  . /etc/os-release
  case "$ID" in ubuntu|debian) ;; *) die "Ubuntu or Debian expected, found $ID." ;; esac

  say "Packages: Docker, firewall, automatic security updates"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -yq ca-certificates curl gnupg openssl ufw unattended-upgrades

  if ! docker compose version >/dev/null 2>&1; then
    # Docker's own repository: the distribution's packages lag, and the
    # production compose file needs Compose 2.24 or newer (`!reset`).
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID ${VERSION_CODENAME} stable" \
      > /etc/apt/sources.list.d/docker.list
    apt-get update -q
    apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  systemctl enable --now docker

  # Security fixes for the operating system arrive on their own.
  printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' \
    > /etc/apt/apt.conf.d/20auto-upgrades

  say "Firewall: SSH, HTTP and HTTPS only"
  # Allow SSH before enabling, or the session that runs this is cut off.
  ufw allow OpenSSH >/dev/null
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
  ufw --force enable >/dev/null
  ufw status | sed 's/^/    /'

  # SSH by key only (threat assessment): a server on the internet has its SSH
  # port tried with passwords from the first hour. Only when the account that
  # runs this already has a key — switching passwords off without one would
  # lock its owner out.
  login_user="${SUDO_USER:-root}"
  login_home="$(getent passwd "$login_user" | cut -d: -f6)"
  if [ -s "$login_home/.ssh/authorized_keys" ]; then
    say "SSH: keys only (a key for $login_user is in place)"
    install -d -m 0755 /etc/ssh/sshd_config.d
    printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' \
      > /etc/ssh/sshd_config.d/10-geberit.conf
    if sshd -t; then
      systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
    else
      rm -f /etc/ssh/sshd_config.d/10-geberit.conf
      warn "sshd refused the setting; SSH left as it was."
    fi
  else
    warn "No SSH key for $login_user: password logins stay on. Add a key (deploy/README.md, step 2) and run this again."
  fi

  # Building the image takes about 2 GB of memory; small servers get swap.
  mem_kb=$(awk '/MemTotal/ {print $2}' /proc/meminfo)
  if [ "$mem_kb" -lt 3500000 ] && [ "$(swapon --show | wc -l)" -eq 0 ] && [ ! -e /swapfile ]; then
    say "Swap: 2 GB (this server has $((mem_kb / 1024)) MB of memory)"
    fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
fi

command -v docker >/dev/null || die "Docker is not installed (run without --no-system)."
docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is not installed."

# ── 2. Configuration ─────────────────────────────────────────────────────────
if [ ! -f "$ENV_FILE" ]; then
  say "Writing .env with fresh secrets"
  : "${DOMAIN:?Set DOMAIN, e.g. DOMAIN=shop.example.com MANAGER_EMAIL=sales@example.com $0}"
  : "${MANAGER_EMAIL:?Set MANAGER_EMAIL — where customer requests are sent}"
  case "$DOMAIN" in *://*|*/*) die "DOMAIN is a host name only, without https:// or a path." ;; esac
  umask 077
  cat > "$ENV_FILE" <<EOF
# Written by deploy/install.sh on $(date -u +%F). Readable by root only.
# Every secret here was generated on this server and exists nowhere else —
# keep a copy in the company's password manager.

# Both compose files, so plain \`docker compose ...\` uses them; and a fixed
# project name, so volumes and images do not depend on the checkout's folder.
COMPOSE_FILE="docker-compose.yml:deploy/compose.production.yml"
COMPOSE_PROJECT_NAME="geberit"

DOMAIN="$DOMAIN"

POSTGRES_PASSWORD="$(secret 24)"
MEILI_MASTER_KEY="$(secret 32)"
# The app's own search key, made from the master key on the first run.
MEILI_API_KEY=""
ADMIN_SESSION_SECRET="$(secret 32)"
ADMIN_USERNAME="${ADMIN_USERNAME:-admin}"

# ── Mail: without RESEND_API_KEY requests are saved but NOT emailed ──────────
MANAGER_EMAIL="$MANAGER_EMAIL"
MAIL_FROM="${MAIL_FROM:-Geberit <noreply@$DOMAIN>}"
RESEND_API_KEY=""

REQUEST_RETENTION_DAYS="365"

# ── Optional: monitoring and analytics (README, "Monitoring and backups") ────
# SENTRY_DSN=""
# GA4_ID=""
# GOOGLE_SITE_VERIFICATION=""

# ── Optional: advertising (deploy/README.md, "Реклама") ─────────────────────
# GOOGLE_ADS_ID="AW-..."
# GOOGLE_ADS_LEAD_LABEL=""
# META_PIXEL_ID=""
# META_DOMAIN_VERIFICATION=""
# PRODUCT_FEEDS="on"

# ── Backups off the server (README, "Off the server, encrypted") ─────────────
# The owner's PUBLIC key; the private one never comes to this server.
BACKUP_KEYS_DIR="./backup-keys"
# BACKUP_S3_ENDPOINT=""
# BACKUP_S3_REGION="auto"
# BACKUP_S3_BUCKET=""
# BACKUP_S3_ACCESS_KEY_ID=""
# BACKUP_S3_SECRET_ACCESS_KEY=""
EOF
  umask 022
fi
chmod 600 "$ENV_FILE"

DOMAIN="$(env_get DOMAIN)"
[ -n "$DOMAIN" ] || die ".env has no DOMAIN."
grep -q '^COMPOSE_FILE=' "$ENV_FILE" || env_set COMPOSE_FILE "docker-compose.yml:deploy/compose.production.yml"
grep -q '^COMPOSE_PROJECT_NAME=' "$ENV_FILE" || env_set COMPOSE_PROJECT_NAME geberit

# The owner's public key for off-site backups lives in a folder of its own
# (docker-compose.yml says why a folder).
keys_dir="$(env_get BACKUP_KEYS_DIR)"; keys_dir="${keys_dir:-./backup-keys}"
install -d -m 0755 "$keys_dir"
if [ ! -s "$keys_dir/backup-public.pem" ]; then
  warn "No backup public key in $keys_dir/: backups stay on this server only. deploy/README.md, step 5."
fi

# ── 3. Build, back up, migrate, start ────────────────────────────────────────
# A changed Caddyfile recreates the proxy (deploy/compose.production.yml).
CADDYFILE_SHA256="$(sha256sum deploy/Caddyfile | cut -d' ' -f1)"
export CADDYFILE_SHA256

# Every compose command checks every service's variables, and the app's
# search key can only be made once search is running. Until then, a stand-in
# that no container started with it ever uses for real.
if [ -z "$(env_get MEILI_API_KEY)" ]; then export MEILI_API_KEY=pending; fi

if [ "$BUILD" -eq 1 ]; then
  say "Building the images (several minutes the first time)"
  # --pull: the base image's security fixes come with every update.
  docker compose --profile tools build --pull web migrate backup
fi

if [ -n "$(docker compose ps -q db 2>/dev/null)" ]; then
  say "Backing up before changing anything"
  # Always: without the public key the copy stays on this server, which is
  # still a copy to go back to if the update goes wrong.
  docker compose run --rm backup
fi

# The images we do not build — PostgreSQL, Meilisearch, Caddy — get their
# security fixes only when pulled; `up` alone never does (threat assessment).
say "Fetching updates of PostgreSQL, Meilisearch and Caddy"
docker compose pull --quiet db search proxy

say "Starting the database and search"
docker compose up -d --wait db search

if [ -z "$(env_get MEILI_API_KEY)" ]; then
  say "Creating the app's own search key"
  app_key="$(docker compose run --rm --no-deps -T \
      -e MEILI_MASTER_KEY="$(env_get MEILI_MASTER_KEY)" migrate npm run -s meili:key \
    | sed -n 's/^MEILI_API_KEY="\(.*\)"$/\1/p')"
  [ -n "$app_key" ] || die "Could not create the search key."
  env_set MEILI_API_KEY "$app_key"
  unset MEILI_API_KEY
fi

say "Applying migrations and rebuilding the search index"
# A password for the owner account, given to the seed through the environment
# of this one command and never written down. The seed uses it only if there
# is no admin account yet — which is decided by the database, not by whether
# this is the first run, so a first run that failed halfway still ends with
# an account.
ADMIN_PASSWORD_NEW="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-20)"
migrate_log="$(mktemp)"
ADMIN_PASSWORD="$ADMIN_PASSWORD_NEW" docker compose run --rm -T migrate 2>&1 | tee "$migrate_log"
grep -q '^Seeded owner admin' "$migrate_log" || ADMIN_PASSWORD_NEW=""
rm -f "$migrate_log"

say "Starting the site"
# --no-deps: the migration has just run; letting `up` start the one-shot
# migrate service again would migrate and reindex a second time.
docker compose up -d --wait --no-deps web proxy

# ── 4. Timers ────────────────────────────────────────────────────────────────
if [ "$SYSTEM" -eq 1 ]; then
  say "Nightly backup and personal-data erasure"
  for unit in geberit-backup.service geberit-backup.timer geberit-purge.service geberit-purge.timer; do
    sed "s|@APP_DIR@|$APP_DIR|g" "deploy/systemd/$unit" > "/etc/systemd/system/$unit"
  done
  systemctl daemon-reload
  systemctl enable --now geberit-backup.timer geberit-purge.timer >/dev/null
  systemctl list-timers 'geberit-*' --no-pager | sed 's/^/    /'
fi

# ── 5. Check from the outside in ─────────────────────────────────────────────
say "Checking https://$DOMAIN"
ok=0
for _ in $(seq 1 30); do
  # --resolve: asks this server even if DNS is still on its way. Certificate
  # checking stays on for a real domain; localhost uses Caddy's own CA.
  if [ "$DOMAIN" = localhost ]; then insecure=(-k); else insecure=(); fi
  code="$(curl -s "${insecure[@]}" -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/uk" || true)"
  [ "$code" = 200 ] && { ok=1; break; }
  sleep 2
done
if [ "$ok" -eq 1 ]; then
  echo "    https://$DOMAIN/uk answers 200"
else
  warn "https://$DOMAIN did not answer yet (last status: ${code:-none})."
  warn "Usually DNS: $DOMAIN must point at this server before a certificate can be issued."
  warn "Logs: docker compose logs proxy web"
fi

if docker compose logs web 2>&1 | grep -F "[startup]"; then
  warn "The site started with the warnings above. They are about .env; fix and run this again."
fi

if [ -n "$ADMIN_PASSWORD_NEW" ]; then
  cat <<EOF

  ┌──────────────────────────────────────────────────────────────┐
    Admin panel:  https://$DOMAIN/admin
    User:         $(env_get ADMIN_USERNAME)
    Password:     $ADMIN_PASSWORD_NEW
    Shown once and stored nowhere. Change it after signing in.
    The first sign-in shows a QR code: scan it with an
    authenticator app (Google Authenticator, 1Password…).
  └──────────────────────────────────────────────────────────────┘
EOF
fi
say "Done"
