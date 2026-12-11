import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

/**
 * The database client must be importable with no DATABASE_URL.
 *
 * `next build` imports every route, and the Docker builder has no database.
 * When the client was created on import, the image could not be built at all
 * — and nothing caught it, because every environment that ran the build had
 * a `.env`. This runs the import in a child process with the variable removed.
 */
function run(code: string): string {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  return execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], {
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

test("importing the client without DATABASE_URL does not throw", () => {
  const out = run(`await import("./src/lib/db.ts"); console.log("imported");`);
  assert.match(out, /imported/);
});

test("the first use without DATABASE_URL still fails, and says why", () => {
  const out = run(`
    const { prisma } = await import("./src/lib/db.ts");
    try { prisma.product; console.log("no error"); }
    catch (e) { console.log("error: " + e.message); }
  `);
  assert.match(out, /error: DATABASE_URL is not set/);
});

test("the client proxies queries and transactions to a real client", async () => {
  if (!process.env.DATABASE_URL) return;
  const { prisma } = await import("../src/lib/db");
  const [{ one }] = await prisma.$queryRaw<{ one: number }[]>`SELECT 1 AS one`;
  assert.equal(one, 1);
  const count = await prisma.$transaction(async (tx) => tx.setting.count());
  assert.equal(typeof count, "number");
  await prisma.$disconnect();
});
