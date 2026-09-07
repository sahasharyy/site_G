/**
 * An isolated PostgreSQL database per test file.
 *
 * Not a schema. `?schema=` in the connection string is **ignored** when Prisma
 * runs through a driver adapter — `@prisma/adapter-pg` hands the string to
 * `pg`, which knows nothing about Prisma's parameter, and `search_path` stays
 * `"$user", public`. An earlier version of these tests believed it was working
 * in a schema of its own and was in fact reading and writing the development
 * database, which is why two suites that passed alone failed together.
 *
 * A separate database has no such ambiguity: the name is in the connection
 * string and postgres either connects to it or does not.
 */

import { execFileSync } from "node:child_process";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

function baseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. These tests exercise transactional writes and need a real PostgreSQL instance."
    );
  }
  return url;
}

/** Swap the database name in a connection string, dropping any query string. */
function withDatabase(url: string, database: string): string {
  const u = new URL(url);
  u.pathname = `/${database}`;
  u.search = "";
  return u.toString();
}

export interface TestDatabase {
  prisma: PrismaClient;
  url: string;
  drop: () => Promise<void>;
}

/**
 * Create a database named after the suite, migrate it, and return a client.
 * Any leftover from a previous crashed run is dropped first.
 */
export async function createTestDatabase(name: string): Promise<TestDatabase> {
  const base = baseUrl();
  const url = withDatabase(base, name);

  const admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: base }) });
  await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.$executeRawUnsafe(`CREATE DATABASE "${name}"`);
  await admin.$disconnect();

  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  return {
    prisma,
    url,
    drop: async () => {
      await prisma.$disconnect();
      const a = new PrismaClient({ adapter: new PrismaPg({ connectionString: base }) });
      // FORCE terminates any connection the pool has not released yet.
      await a.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      await a.$disconnect();
    },
  };
}

/** Empty every table between tests, leaving the schema in place. */
export async function truncateAll(prisma: PrismaClient): Promise<void> {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Stock","Attribute","Media","Translation","Content","PriceOverride",
             "OrderRequestItem","OrderRequest","Product","Category",
             "ImportLog","ImportSnapshot","Setting","AdminUser" RESTART IDENTITY CASCADE`
  );
}
