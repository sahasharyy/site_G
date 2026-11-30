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
 *
 * Exits non-zero on any failure, so cron or a systemd timer notices; nothing
 * is left behind that looks like a good backup and is not one.
 *
 * Copying the file off this machine is not done here: where it goes (another
 * server, object storage) and under whose account is an operator's decision.
 * A backup on the same disk as the database is not a backup against losing
 * that disk.
 */

import { backupDatabase } from "@/lib/ops/backup";
import { captureException } from "@/lib/observability/sentry";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is not set.");
  const dir = process.env.BACKUP_DIR || "var/backups";
  const keepDays = Number(process.env.BACKUP_KEEP_DAYS || 30);
  if (!Number.isFinite(keepDays) || keepDays < 1) throw new Error("BACKUP_KEEP_DAYS must be a whole number of days, 1 or more.");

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
  console.log(`  ${((Date.now() - started) / 1000).toFixed(1)} s`);
}

main().catch(async (error) => {
  console.error(`✗ Backup failed: ${error instanceof Error ? error.message : String(error)}`);
  await captureException(error, { job: "backup" });
  process.exit(1);
});
