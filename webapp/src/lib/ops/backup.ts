/**
 * Database backups that are known to restore (E3).
 *
 * A backup nobody has restored is a hope. Every run here therefore does the
 * whole loop: dump, restore the dump into a scratch database, compare every
 * table's row count with the source, drop the scratch database — and only
 * then give the file its final name. A dump that fails any step is deleted
 * and the run exits non-zero; nothing half-made is left looking like a backup.
 *
 * The counts are taken inside the **same snapshot** the dump is made from
 * (`pg_export_snapshot` + `pg_dump --snapshot`), so a busy database cannot
 * make a good backup look bad, or a bad one look good, by changing between
 * the dump and the count.
 *
 * Credentials reach `pg_dump` and `pg_restore` through libpq's environment
 * variables, never the command line, where any user on the machine could read
 * them in the process list.
 *
 * The dump contains personal data (customer requests). It is written with
 * owner-only permissions, and old dumps are pruned after `BACKUP_KEEP_DAYS` —
 * otherwise an erasure under the retention rule (D3) would live on in every
 * backup taken before it, indefinitely.
 */

import { spawn } from "node:child_process";
import { chmod, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "pg";

export class BackupError extends Error {
  name = "BackupError";
}

export type TableCounts = Record<string, number>;

const NAME = /^geberit-(\d{8}T\d{6}Z)\.dump$/;

/** `geberit-20261130T093000Z.dump` — sortable, and parseable back to a date. */
export function backupFileName(at: Date): string {
  const stamp = at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return `geberit-${stamp}.dump`;
}

function parseStamp(stamp: string): Date {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(stamp)!;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
}

/** libpq environment for a connection string, so no secret is ever an argument. */
export function libpqEnv(databaseUrl: string): NodeJS.ProcessEnv {
  const u = new URL(databaseUrl);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: decodeURIComponent(u.hostname),
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
  };
  const sslmode = u.searchParams.get("sslmode");
  if (sslmode) env.PGSSLMODE = sslmode;
  return env;
}

function withDatabase(databaseUrl: string, database: string): string {
  const u = new URL(databaseUrl);
  u.pathname = `/${database}`;
  return u.toString();
}

/**
 * `pg_dump` / `pg_restore`, from `PG_BIN_DIR` when set, else from PATH.
 *
 * PATH is not always the right answer: Debian's wrapper picks the *newest*
 * client installed, and a machine can easily carry a newer client than the
 * server it backs up.
 */
export function pgBinary(name: "pg_dump" | "pg_restore", dir = process.env.PG_BIN_DIR): string {
  return dir ? join(dir, name) : name;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) =>
      reject(new BackupError(`${command} could not be started (${error.message}). Is the PostgreSQL client installed?`))
    );
    child.on("close", (code) =>
      code === 0 ? resolve(stdout) : reject(new BackupError(`${command} exited with ${code}: ${stderr.trim()}`))
    );
  });
}

/** `pg_dump (PostgreSQL) 16.15 (Ubuntu …)` → 16. */
export function parseClientMajor(versionOutput: string): number | null {
  const m = /\(PostgreSQL\) (\d+)/.exec(versionOutput);
  return m ? Number(m[1]) : null;
}

/**
 * A dump made by a newer pg_dump can contain settings an older server does not
 * know — pg_dump 17 writes `SET transaction_timeout`, which 16 rejects — so it
 * will not restore there. Found by CI, whose runner carries a newer client
 * than the PostgreSQL 16 it tests against. Refused up front, with the fix in
 * the message, rather than reported afterwards as a corrupt dump.
 */
export function versionProblem(clientMajor: number | null, serverMajor: number): string | null {
  if (clientMajor === null) return "Could not tell which version pg_dump is.";
  // NaN compares false with everything, so an unreadable version would
  // otherwise pass every check below — which is how this was first written.
  if (!Number.isFinite(serverMajor)) return "Could not tell which version the server is.";
  if (clientMajor > serverMajor) {
    return (
      `pg_dump is PostgreSQL ${clientMajor}, the server it must restore into is ${serverMajor}. ` +
      `A dump from a newer pg_dump may not restore into an older server. ` +
      `Install the ${serverMajor} client and point PG_BIN_DIR at it (e.g. /usr/lib/postgresql/${serverMajor}/bin).`
    );
  }
  return null;
}

async function serverMajor(connectionString: string): Promise<number> {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const { rows } = await client.query<{ v: string }>("SELECT current_setting('server_version_num') AS v");
    return Math.floor(Number(rows[0].v) / 10000);
  } finally {
    await client.end();
  }
}

/** pg_restore's own words for a file that ends too soon or is not a dump. */
const DAMAGED = /end of file|could not read from input file|input file is too short|not appear to be a valid archive|corrupt/i;

/**
 * "Truncated or corrupt" only when pg_restore says so. Any other failure —
 * a version mismatch, a missing extension, permissions — gets pg_restore's
 * own words without that label: CI's first backup failure was a version
 * mismatch reported as a corrupt file, which sends whoever reads it looking
 * at the wrong thing.
 */
export function describeRestoreFailure(detail: string): string {
  return DAMAGED.test(detail)
    ? `The dump could not be restored — it is truncated or corrupt. (${detail})`
    : `The dump could not be restored. (${detail})`;
}

/** Row count of every table in `public`, by name. */
export async function tableCounts(client: Client): Promise<TableCounts> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`
  );
  const counts: TableCounts = {};
  for (const { name } of rows) {
    const r = await client.query<{ n: string }>(`SELECT count(*) AS n FROM public."${name.replace(/"/g, '""')}"`);
    counts[name] = Number(r.rows[0].n);
  }
  return counts;
}

/** Dump to `file`; return the row counts of the snapshot the dump was made from. */
export async function dumpDatabase(databaseUrl: string, file: string): Promise<TableCounts> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows } = await client.query<{ id: string }>("SELECT pg_export_snapshot() AS id");
    const counts = await tableCounts(client);
    // The transaction holding the snapshot must stay open until pg_dump has
    // attached to it; it is committed after the dump finishes.
    await run(
      pgBinary("pg_dump"),
      ["--format=custom", "--no-owner", "--no-privileges", `--snapshot=${rows[0].id}`, `--file=${file}`],
      libpqEnv(databaseUrl)
    );
    await client.query("COMMIT");
    return counts;
  } finally {
    await client.end();
  }
}

export function compareCounts(expected: TableCounts, actual: TableCounts): string[] {
  const problems: string[] = [];
  for (const table of new Set([...Object.keys(expected), ...Object.keys(actual)])) {
    if (!(table in actual)) problems.push(`${table}: missing from the restore`);
    else if (!(table in expected)) problems.push(`${table}: in the restore but not in the source`);
    else if (expected[table] !== actual[table])
      problems.push(`${table}: ${expected[table]} rows in the source, ${actual[table]} restored`);
  }
  return problems;
}

/**
 * Restore `file` into a scratch database and compare it with `expected`.
 * Throws `BackupError` naming what went wrong; always drops the scratch database.
 *
 * `verifyUrl` is the server to restore on — by default the source server,
 * which needs the role to have CREATEDB. A separate server is better and is
 * what `BACKUP_VERIFY_URL` is for: a restore that works on the machine that
 * made the dump proves less than one that works somewhere else.
 */
export async function verifyDump(
  file: string,
  expected: TableCounts,
  verifyUrl: string
): Promise<TableCounts> {
  const scratch = `restore_check_${Date.now()}_${process.pid}`;
  const admin = new Client({ connectionString: verifyUrl });
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE "${scratch}"`);
    const target = withDatabase(verifyUrl, scratch);
    try {
      await run(
        pgBinary("pg_restore"),
        ["--exit-on-error", "--no-owner", "--no-privileges", `--dbname=${scratch}`, file],
        libpqEnv(target)
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message.split("\n")[0] : String(error);
      throw new BackupError(describeRestoreFailure(detail));
    }
    const restored = new Client({ connectionString: target });
    await restored.connect();
    let actual: TableCounts;
    try {
      actual = await tableCounts(restored);
    } finally {
      await restored.end();
    }
    const problems = compareCounts(expected, actual);
    if (problems.length) {
      throw new BackupError(`The restored copy does not match the source:\n  ${problems.join("\n  ")}`);
    }
    return actual;
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS "${scratch}" WITH (FORCE)`).catch(() => {});
    await admin.end();
  }
}

/**
 * Delete verified dumps older than `keepDays`, judged by the time in the
 * name. Never the newest one, whatever its age: a pruning rule must not be
 * able to leave no backup at all. Files with other names are not touched.
 */
export async function pruneBackups(dir: string, keepDays: number, now = new Date()): Promise<string[]> {
  const dumps = (await readdir(dir))
    .map((name) => ({ name, m: NAME.exec(name) }))
    .filter((f): f is { name: string; m: RegExpExecArray } => f.m !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
  const cutoff = now.getTime() - keepDays * 86_400_000;
  const removed: string[] = [];
  for (const f of dumps.slice(0, -1)) {
    if (parseStamp(f.m[1]).getTime() < cutoff) {
      await rm(join(dir, f.name));
      removed.push(f.name);
    }
  }
  return removed;
}

export interface BackupReport {
  file: string;
  bytes: number;
  counts: TableCounts;
  pruned: string[];
}

export async function backupDatabase(options: {
  databaseUrl: string;
  dir: string;
  keepDays: number;
  verifyUrl?: string;
  now?: Date;
}): Promise<BackupReport> {
  const now = options.now ?? new Date();
  await mkdir(options.dir, { recursive: true, mode: 0o700 });
  const file = join(options.dir, backupFileName(now));
  const partial = `${file}.partial`;
  const verifyUrl = options.verifyUrl ?? options.databaseUrl;
  const problem = versionProblem(
    parseClientMajor(await run(pgBinary("pg_dump"), ["--version"], process.env)),
    await serverMajor(verifyUrl)
  );
  if (problem) throw new BackupError(problem);
  try {
    const counts = await dumpDatabase(options.databaseUrl, partial);
    await chmod(partial, 0o600);
    await verifyDump(partial, counts, verifyUrl);
    await rename(partial, file);
    const pruned = await pruneBackups(options.dir, options.keepDays, now);
    return { file, bytes: (await stat(file)).size, counts, pruned };
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}
