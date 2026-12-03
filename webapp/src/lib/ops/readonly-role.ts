/**
 * A database login for the owner/administrator to read, not write — and not
 * read customers' personal data (owner's decision after the security review).
 *
 * Changes go through the admin panel, which validates, keeps the search index
 * in step and journals who looked at whose personal data. Direct SQL would do
 * none of that, so this role can SELECT and nothing else, and cannot SELECT:
 *  - the personal columns of OrderRequest (the same PERSONAL_FIELDS the
 *    retention rule erases),
 *  - admin sessions, password hashes, or the IPs in the access journal.
 * Sessions are read-only by default, queries time out after 30 s and at most
 * three connections are open, so a heavy report cannot starve the site.
 *
 * Grants are rebuilt from scratch on every run (revoke all, grant again), so
 * running it after a migration picks up new tables. A new table holding
 * personal data must be added to EXCLUDED here before that rerun.
 */

import { PERSONAL_FIELDS } from "@/lib/admin/personal-data";

/** Tables the role may not read at all. */
export const EXCLUDED_TABLES = ["AdminSession"];

/** Columns the role may not read, per table. */
export const EXCLUDED_COLUMNS: Record<string, string[]> = {
  OrderRequest: [...PERSONAL_FIELDS],
  AdminUser: ["passwordHash", "totpSecret", "totpPendingSecret"],
  RequestAccess: ["ip"],
};

export interface TableColumns {
  table: string;
  columns: string[];
}

const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;

export function validRoleName(name: string): boolean {
  return /^[a-z_][a-z0-9_]{2,40}$/.test(name);
}

/** The statements that give `role` exactly the access described above. */
export function readonlyGrants(role: string, database: string, tables: TableColumns[]): string[] {
  if (!validRoleName(role)) throw new Error(`role name "${role}" is not a plain lower-case identifier`);
  const r = ident(role);
  const out = [
    `REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${r}`,
    `REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${r}`,
    `GRANT CONNECT ON DATABASE ${ident(database)} TO ${r}`,
    `GRANT USAGE ON SCHEMA public TO ${r}`,
  ];
  for (const { table, columns } of tables) {
    if (EXCLUDED_TABLES.includes(table)) continue;
    const hidden = EXCLUDED_COLUMNS[table];
    if (!hidden) {
      out.push(`GRANT SELECT ON ${ident(table)} TO ${r}`);
      continue;
    }
    const visible = columns.filter((c) => !hidden.includes(c));
    // Column grants: SELECT * fails for this role, which is the point — it has
    // to name the columns it may see.
    if (visible.length) out.push(`GRANT SELECT (${visible.map(ident).join(", ")}) ON ${ident(table)} TO ${r}`);
  }
  out.push(
    `ALTER ROLE ${r} SET default_transaction_read_only = on`,
    `ALTER ROLE ${r} SET statement_timeout = '30s'`,
    `ALTER ROLE ${r} CONNECTION LIMIT 3`
  );
  return out;
}
