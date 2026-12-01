/**
 * Back up the database, and prove the backup restores (E3).
 *
 *   npm run backup:db
 *
 * Environment:
 *   DATABASE_URL        the database to back up (required)
 *   BACKUP_DIR          where dumps go (default var/backups)
 *   BACKUP_KEEP_DAYS    verified dumps older than this are deleted (default 30)
 *   BACKUP_VERIFY_URL   server to test-restore on (default: the source server,
 *                       whose role then needs CREATEDB)
 *   SENTRY_DSN          a failure is also reported there
 *   BACKUP_PUBLIC_KEY_FILE (or BACKUP_PUBLIC_KEY, the PEM itself)
 *                       encrypts the copy that leaves the server; see
 *                       `npm run backup:keygen`
 *   BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID,
 *   BACKUP_S3_SECRET_ACCESS_KEY [, BACKUP_S3_REGION, BACKUP_S3_PREFIX,
 *   BACKUP_S3_FORCE_PATH_STYLE=1]
 *                       where the encrypted copy goes. Never without a key:
 *                       a plain dump of customers' details does not leave.
 *
 * Exits non-zero on any failure, so cron or a systemd timer notices; nothing
 * is left behind that looks like a good backup and is not one.
 *
 * A backup on the same disk as the database is not a backup against losing
 * that disk: with BACKUP_S3_* set, the verified dump is encrypted to the
 * owner's public key and sent to object storage elsewhere, and the run fails
 * unless the store confirms it received exactly those bytes.
 */

import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { backupDatabase } from "@/lib/ops/backup";
import { encryptBackup } from "@/lib/ops/backup-crypto";
import { offsiteConfigFromEnv, uploadOffsite } from "@/lib/ops/offsite";
import { captureException } from "@/lib/observability/sentry";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");
  const dir = process.env.BACKUP_DIR || "var/backups";
  const keepDays = Number(process.env.BACKUP_KEEP_DAYS || 30);
  if (!Number.isFinite(keepDays) || keepDays < 1) throw new Error("BACKUP_KEEP_DAYS must be a whole number of days, 1 or more.");

  // Decided before the dump, so a misconfiguration fails fast and loudly.
  const offsite = offsiteConfigFromEnv();
  // Read only when it is needed: compose always names a key file, and with no
  // store configured a missing file must not stop the local backup.
  const publicKey = !offsite
    ? undefined
    : process.env.BACKUP_PUBLIC_KEY_FILE
      ? await readFile(process.env.BACKUP_PUBLIC_KEY_FILE, "utf8").catch(() => undefined)
      : process.env.BACKUP_PUBLIC_KEY;
  if (offsite && !publicKey) {
    throw new Error("BACKUP_S3_* is set but no readable BACKUP_PUBLIC_KEY_FILE: a dump of customers' details is never sent unencrypted.");
  }

  const started = Date.now();
  const report = await backupDatabase({
    databaseUrl,
    dir,
    keepDays,
    verifyUrl: process.env.BACKUP_VERIFY_URL || undefined,
  });

  const rows = Object.values(report.counts).reduce((a, b) => a + b, 0);
  console.log(`✓ ${report.file}`);
  console.log(`  ${(report.bytes / 1024).toFixed(0)} KiB, ${Object.keys(report.counts).length} tables, ${rows} rows`);
  console.log(`  restored into a scratch database and every table's row count matched`);
  if (report.pruned.length) console.log(`  pruned (older than ${keepDays} days): ${report.pruned.join(", ")}`);

  if (offsite && publicKey) {
    const sealed = encryptBackup(await readFile(report.file), publicKey);
    // A random part in the name (threat assessment): the store's key can
    // only write, but whoever takes the server could still overwrite older
    // copies — if their names could be guessed. Without listing rights, these
    // cannot. Turn on versioning or object lock in the store as well (README).
    const remoteName = `${basename(report.file).replace(/\.dump$/, "")}-${randomBytes(8).toString("hex")}.dump.enc`;
    const sent = await uploadOffsite(offsite, remoteName, sealed);
    console.log(`✓ off the server: ${offsite.bucket}/${sent.key}`);
    console.log(`  ${(sent.bytes / 1024).toFixed(0)} KiB encrypted; the store confirmed the MD5 (${sent.md5})`);
  } else {
    console.log("  (no BACKUP_S3_* — this copy is on this server only)");
  }
  console.log(`  ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().catch(async (error) => {
  console.error(`✗ Backup failed: ${error instanceof Error ? error.message : String(error)}`);
  await captureException(error, { job: "backup" });
  process.exit(1);
});
