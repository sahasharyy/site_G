import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { Client } from "pg";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";
import { readonlyGrants, EXCLUDED_COLUMNS } from "../src/lib/ops/readonly-role";
import { PERSONAL_FIELDS } from "../src/lib/admin/personal-data";

const ROLE = `ro_test_${process.pid}`;
let db: TestDatabase;
let ro: Client;

const script = (...args: string[]) =>
  new Promise<{ code: number; out: string }>((resolve) =>
    execFile("npx", ["tsx", "scripts/db-readonly-role.ts", ROLE, ...args], { env: { ...process.env, DATABASE_URL: db.url }, timeout: 60_000 },
      (e, stdout, stderr) => resolve({ code: (e as { code?: number } | null)?.code ?? 0, out: `${stdout}${stderr}` })));

before(async () => {
  db = await createTestDatabase("geberit_test_readonly");
  await db.prisma.$executeRawUnsafe(`INSERT INTO "OrderRequest" (id, no, status, name, phone, ship) VALUES ('r1', 'ZV-TEST', 'NEW', 'Олександра', '+380671234567', 'NP')`);
  const r = await script();
  assert.equal(r.code, 0, r.out);
  const password = r.out.match(/password \(shown once\): (\S+)/)![1];
  const u = new URL(db.url);
  u.username = ROLE;
  u.password = password;
  ro = new Client({ connectionString: u.toString() });
  await ro.connect();
});

after(async () => {
  await ro?.end();
  const dropped = await script("--drop");
  const left = await db.prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT count(*) AS n FROM pg_roles WHERE rolname = '${ROLE}'`);
  await db.drop();
  assert.equal(dropped.code, 0, dropped.out);
  assert.equal(Number(left[0].n), 0, "--drop left the role behind");
});

const denied = async (sql: string) => assert.rejects(ro.query(sql), /permission denied|read-only transaction/, sql);

describe("the read-only login", () => {
  test("reads the catalogue, journals and the business side of requests", async () => {
    await ro.query(`SELECT count(*) FROM "Product"`);
    await ro.query(`SELECT count(*) FROM "ImportLog"`);
    const { rows } = await ro.query(`SELECT no, status, "createdAt" FROM "OrderRequest"`);
    assert.equal(rows[0].no, "ZV-TEST");
    await ro.query(`SELECT username, role FROM "AdminUser"`);
  });

  test("cannot read customers' personal data, password hashes, sessions or admin IPs", async () => {
    for (const col of PERSONAL_FIELDS) await denied(`SELECT "${col}" FROM "OrderRequest"`);
    await denied(`SELECT * FROM "OrderRequest"`);
    await denied(`SELECT "passwordHash" FROM "AdminUser"`);
    await denied(`SELECT "totpSecret" FROM "AdminUser"`);
    await denied(`SELECT "totpPendingSecret" FROM "AdminUser"`);
    await denied(`SELECT * FROM "AdminSession"`);
    await denied(`SELECT ip FROM "RequestAccess"`);
  });

  test("cannot change anything", async () => {
    await denied(`UPDATE "Setting" SET value = '1' WHERE key = 'eur_rate'`);
    await denied(`INSERT INTO "AdminUser" (username, "passwordHash", role) VALUES ('x', 'y', 'OWNER')`);
    await denied(`DELETE FROM "OrderRequest"`);
  });

  test("cannot run away with the server", async () => {
    assert.equal((await ro.query("SHOW statement_timeout")).rows[0].statement_timeout, "30s");
    assert.equal((await ro.query("SHOW default_transaction_read_only")).rows[0].default_transaction_read_only, "on");
  });

  test("running it again refreshes grants and keeps the password", async () => {
    const again = await script();
    assert.equal(again.code, 0, again.out);
    assert.doesNotMatch(again.out, /password \(shown once\)/, "a rerun changed the password");
    await ro.query(`SELECT count(*) FROM "Product"`);
  });
});

test("the personal columns hidden are exactly the ones the retention rule erases", () => {
  assert.deepEqual(EXCLUDED_COLUMNS.OrderRequest, [...PERSONAL_FIELDS]);
  const sql = readonlyGrants("r_x", "d", [{ table: "OrderRequest", columns: ["id", "no", "name", "phone"] }]).join("\n");
  assert.match(sql, /GRANT SELECT \("id", "no"\) ON "OrderRequest"/);
  assert.throws(() => readonlyGrants("Robert'); DROP", "d", []), /identifier/);
});
