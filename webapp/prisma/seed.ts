// Bootstrap seed — configuration and the first admin account only.
//
// There is deliberately no catalogue data here. Positions arrive through the
// import gateway from the accounting system's `products` export (contract §4);
// inventing sample articles would put strings into the database that no
// manufacturer ever printed, and the old 18-position demo catalogue is exactly
// what the roadmap asks to be replaced by a real import.
//
// Idempotent: safe to run on every deploy.

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { scryptSync, randomBytes } from "crypto";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set — cannot seed. Copy .env.example to .env first.");
}
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

function hashPassword(password: string): string {
  // Same format and cost as src/lib/admin-auth.ts (kept in step by hand: the
  // seed runs in the migrator with its own module resolution).
  const N = 2 ** 16;
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }).toString("hex");
  return `scrypt:${N}:${salt}:${hash}`;
}

/// Placeholder EUR→UAH rate. The real one is set in the admin panel and
/// refreshed by hand every few quarters; this only exists so the storefront has
/// something to divide by before anyone has visited the settings screen.
const PLACEHOLDER_EUR_RATE = "45.00";

async function main() {
  // Settings — created if absent, never overwritten: re-seeding must not
  // silently reset a rate someone set deliberately.
  const settings: { key: string; value: string }[] = [
    { key: "eur_rate", value: PLACEHOLDER_EUR_RATE },
  ];

  for (const s of settings) {
    const existing = await prisma.setting.findUnique({ where: { key: s.key } });
    if (!existing) {
      await prisma.setting.create({ data: s });
      console.log(`Seeded setting "${s.key}" = ${s.value}`);
      if (s.key === "eur_rate") {
        console.warn(
          `! eur_rate is a placeholder (${PLACEHOLDER_EUR_RATE}). Set the real rate in the admin panel.`
        );
      }
    }
  }

  // First OWNER account. No default password: an application that ships with a
  // known password is compromised the first time it is exposed (CLAUDE.md,
  // "Інваріанти безпеки"). Without ADMIN_PASSWORD no account is created.
  if ((await prisma.adminUser.count()) === 0) {
    const username = process.env.ADMIN_USERNAME;
    const password = process.env.ADMIN_PASSWORD;
    // Same floor as the panel (src/lib/admin-auth.ts, MIN_PASSWORD_LENGTH);
    // written here rather than imported, because the seed runs in the
    // migrator image with its own module resolution.
    if (username && password && password.length < 12) {
      console.warn(`! ADMIN_PASSWORD is ${password.length} characters; at least 12 are required — no account created.`);
    } else if (username && password) {
      await prisma.adminUser.create({
        data: { username, passwordHash: hashPassword(password), role: "OWNER" },
      });
      console.log(`Seeded owner admin "${username}".`);
    } else {
      console.warn(
        "! No admin account exists and ADMIN_USERNAME / ADMIN_PASSWORD are not set — skipping."
      );
    }
  }

  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
