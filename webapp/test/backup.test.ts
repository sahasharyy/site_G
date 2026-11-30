import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, stat, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";
import {
  backupDatabase,
  backupFileName,
  BackupError,
  compareCounts,
  dumpDatabase,
  libpqEnv,
  pruneBackups,
  verifyDump,
} from "../src/lib/ops/backup";

let db: TestDatabase;
let dir: string;

before(async () => {
  db = await createTestDatabase("geberit_test_backup");
  dir = await mkdtemp(join(tmpdir(), "geberit-backup-"));
  await db.prisma.setting.create({ data: { key: "eur_rate", value: "45.00" } });
});

after(async () => {
  await rm(dir, { recursive: true, force: true });
  await db.drop();
});

describe("a backup", () => {
  test("is dumped, restored elsewhere, compared table by table — and only then kept", async () => {
    const report = await backupDatabase({ databaseUrl: db.url, dir, keepDays: 30, now: new Date("2026-11-30T09:00:00Z") });
    assert.equal(report.file, join(dir, "geberit-20261130T090000Z.dump"));
    assert.equal(report.counts.Setting, 1);
    assert.ok(report.counts._prisma_migrations > 0, "the migration history is part of what is restored");
    assert.deepEqual(await readdir(dir), ["geberit-20261130T090000Z.dump"], "no .partial left behind");
    assert.equal((await stat(report.file)).mode & 0o777, 0o600, "it holds personal data: owner-only");
  });

  test("leaves no scratch database behind", async () => {
    const rows = await db.prisma.$queryRaw<{ datname: string }[]>`
      SELECT datname FROM pg_database WHERE datname LIKE 'restore_check_%'`;
    assert.deepEqual(rows, []);
  });

  test("a truncated dump is refused, in words that say so", async () => {
    const file = join(dir, "cut.dump.partial");
    const counts = await dumpDatabase(db.url, file);
    const { size } = await stat(file);
    await truncate(file, Math.floor(size / 2));
    await assert.rejects(verifyDump(file, counts, db.url), (error: Error) => {
      assert.ok(error instanceof BackupError);
      assert.match(error.message, /truncated or corrupt/);
      return true;
    });
    await rm(file);
  });

  test("a restore with different contents is refused, naming the table", async () => {
    const file = join(dir, "differs.dump.partial");
    const counts = await dumpDatabase(db.url, file);
    await assert.rejects(verifyDump(file, { ...counts, Setting: counts.Setting + 1 }, db.url), /Setting: 2 rows in the source, 1 restored/);
    await rm(file);
  });

  test("a dump that cannot be test-restored is not kept", async () => {
    // The dump itself succeeds; the restore cannot happen. Kept anyway, it
    // would be exactly the unverified backup this module exists to prevent.
    const d = await mkdtemp(join(tmpdir(), "geberit-backup-unverified-"));
    const nowhere = db.url.replace(/\/geberit_test_backup$/, "/no_such_verify_server_db");
    await assert.rejects(backupDatabase({ databaseUrl: db.url, verifyUrl: nowhere, dir: d, keepDays: 30 }));
    assert.deepEqual(await readdir(d), [], "neither a .dump nor a .partial");
    await rm(d, { recursive: true });
  });

  test("a failed backup leaves nothing that looks like one", async () => {
    const empty = await mkdtemp(join(tmpdir(), "geberit-backup-fail-"));
    const bad = db.url.replace(/\/geberit_test_backup$/, "/no_such_database_here");
    await assert.rejects(backupDatabase({ databaseUrl: bad, dir: empty, keepDays: 30 }));
    assert.deepEqual(await readdir(empty), []);
    await rm(empty, { recursive: true });
  });
});

describe("pruning", () => {
  test("removes dumps past the window, never the newest, never other files", async () => {
    const p = await mkdtemp(join(tmpdir(), "geberit-prune-"));
    const names = [
      backupFileName(new Date("2026-09-01T00:00:00Z")),
      backupFileName(new Date("2026-10-15T00:00:00Z")),
      backupFileName(new Date("2026-11-29T00:00:00Z")),
      "notes.txt",
      "geberit-20200101T000000Z.dump.partial",
    ];
    for (const n of names) await writeFile(join(p, n), "x");
    const removed = await pruneBackups(p, 30, new Date("2026-11-30T00:00:00Z"));
    assert.deepEqual(removed, [names[0], names[1]]);
    assert.deepEqual((await readdir(p)).sort(), [names[2], names[3], names[4]].sort());
    await rm(p, { recursive: true });
  });

  test("keeps the only backup even when it is old", async () => {
    const p = await mkdtemp(join(tmpdir(), "geberit-prune-"));
    const only = backupFileName(new Date("2025-01-01T00:00:00Z"));
    await writeFile(join(p, only), "x");
    assert.deepEqual(await pruneBackups(p, 30, new Date("2026-11-30T00:00:00Z")), []);
    assert.equal(await readFile(join(p, only), "utf8"), "x");
    await rm(p, { recursive: true });
  });
});

describe("details", () => {
  test("the file name is sortable and carries the time", () => {
    assert.equal(backupFileName(new Date("2026-11-30T09:05:07.123Z")), "geberit-20261130T090507Z.dump");
  });

  test("the password goes to libpq's environment, decoded, never into arguments", () => {
    const env = libpqEnv("postgresql://user:p%40ss%2Fw@db.internal:6543/shop?sslmode=require");
    assert.equal(env.PGPASSWORD, "p@ss/w");
    assert.equal(env.PGHOST, "db.internal");
    assert.equal(env.PGPORT, "6543");
    assert.equal(env.PGDATABASE, "shop");
    assert.equal(env.PGSSLMODE, "require");
  });

  test("compareCounts names missing, extra and differing tables", () => {
    assert.deepEqual(compareCounts({ A: 1, B: 2 }, { A: 1, C: 0 }), ["B: missing from the restore", "C: in the restore but not in the source"]);
    assert.deepEqual(compareCounts({ A: 1 }, { A: 1 }), []);
  });
});
