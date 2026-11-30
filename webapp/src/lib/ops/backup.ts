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

function run(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) =>
      reject(new BackupError(`${command} could not be started (${error.message}). Is the PostgreSQL client installed?`))
    );
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new BackupError(`${command} exited with ${code}: ${stderr.trim()}`))
    );
  });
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
      "pg_dump",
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
        "pg_restore",
        ["--exit-on-error", "--no-owner", "--no-privileges", `--dbname=${scratch}`, file],
        libpqEnv(target)
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message.split("\n")[0] : String(error);
      throw new BackupError(`The dump could not be restored — it is truncated or corrupt. (${detail})`);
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
  try {
    const counts = await dumpDatabase(options.databaseUrl, partial);
    await chmod(partial, 0o600);
    await verifyDump(partial, counts, options.verifyUrl ?? options.databaseUrl);
    await rename(partial, file);
    const pruned = await pruneBackups(options.dir, options.keepDays, now);
    return { file, bytes: (await stat(file)).size, counts, pruned };
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}
