/**
 * Make the owner's backup key pair.
 *
 *   npm run backup:keygen -- <directory>
 *
 * Writes backup-public.pem (goes on the server: BACKUP_PUBLIC_KEY_FILE) and
 * backup-private.pem (does NOT go on the server: keep it with the owner — a
 * password manager, a USB key in a safe — it is the only way to read a backup,
 * and losing it loses every backup made with its public half).
 */
import { writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { generateBackupKeys } from "../src/lib/ops/backup-crypto";

async function main() {
  const dir = process.argv[2];
  if (!dir) throw new Error("Usage: npm run backup:keygen -- <directory>");
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const { publicKey, privateKey } = generateBackupKeys();
  await writeFile(join(dir, "backup-public.pem"), publicKey, { mode: 0o644, flag: "wx" });
  await writeFile(join(dir, "backup-private.pem"), privateKey, { mode: 0o600, flag: "wx" });
  console.log(`✓ ${join(dir, "backup-public.pem")}  → the server (BACKUP_PUBLIC_KEY_FILE)`);
  console.log(`✓ ${join(dir, "backup-private.pem")} → the owner, OFF the server; without it no backup can be read`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
