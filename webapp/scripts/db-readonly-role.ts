/**
 * Create or refresh the read-only database login (see src/lib/ops/readonly-role.ts).
 *
 *   npm run db:readonly-role -- [role]            create, or refresh grants
 *   npm run db:readonly-role -- [role] --rotate   also set a new password
 *   npm run db:readonly-role -- [role] --drop     remove it
 *
 * DATABASE_URL must be a role that may create roles (the database owner in
 * docker-compose.yml is). A new password is printed once; it is not stored.
 */
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { readonlyGrants, validRoleName } from "../src/lib/ops/readonly-role";

async function main() {
  const args = process.argv.slice(2);
  const role = args.find((a) => !a.startsWith("--")) ?? "geberit_readonly";
  if (!validRoleName(role)) throw new Error(`"${role}" is not a plain lower-case identifier`);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  const database = decodeURIComponent(new URL(url).pathname.slice(1));
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const exists = (await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role])).rowCount === 1;
    const q = `"${role}"`;

    if (args.includes("--drop")) {
      if (exists) {
        // Exactly what this script grants, taken back — DROP OWNED BY would
        // need membership in the role, which PostgreSQL 16 does not give its
        // creator by default.
        await client.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${q}`);
        await client.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${q}`);
        await client.query(`REVOKE USAGE ON SCHEMA public FROM ${q}`);
        await client.query(`REVOKE CONNECT ON DATABASE "${database.replace(/"/g, '""')}" FROM ${q}`);
        await client.query(`DROP ROLE ${q}`);
      }
      console.log(exists ? `✓ ${role} removed` : `${role} does not exist`);
      return;
    }

    let password: string | null = null;
    if (!exists || args.includes("--rotate")) {
      password = randomBytes(24).toString("base64url");
      // A literal, not a parameter: CREATE/ALTER ROLE does not take parameters.
      // base64url has no quote characters to escape.
      await client.query(`${exists ? "ALTER" : "CREATE"} ROLE ${q} LOGIN PASSWORD '${password}'`);
    }

    const { rows } = await client.query<{ table: string; columns: string[] }>(
      `SELECT table_name AS table, array_agg(column_name::text ORDER BY ordinal_position) AS columns
         FROM information_schema.columns WHERE table_schema = 'public' GROUP BY table_name ORDER BY table_name`
    );
    await client.query("BEGIN");
    for (const sql of readonlyGrants(role, database, rows)) await client.query(sql);
    await client.query("COMMIT");

    console.log(`✓ ${role}: read-only, without customers' personal data, password hashes or sessions`);
    if (password) console.log(`  password (shown once): ${password}`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
