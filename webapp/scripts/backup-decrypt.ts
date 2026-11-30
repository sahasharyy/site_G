/**
 * Open an encrypted backup for a restore.
 *
 *   npm run backup:decrypt -- <backup-private.pem> <file.dump.enc> <file.dump>
 *   pg_restore --no-owner --no-privileges --dbname=<empty database> <file.dump>
 *
 * Refuses a damaged or truncated file, or the wrong key, in so many words.
 */
import { readFile, writeFile } from "node:fs/promises";
import { decryptBackup } from "../src/lib/ops/backup-crypto";

async function main() {
  const [keyFile, input, output] = process.argv.slice(2);
  if (!keyFile || !input || !output) throw new Error("Usage: npm run backup:decrypt -- <private.pem> <in.enc> <out.dump>");
  const plain = decryptBackup(await readFile(input), await readFile(keyFile, "utf8"));
  await writeFile(output, plain, { mode: 0o600, flag: "wx" });
  console.log(`✓ ${output} (${(plain.length / 1024).toFixed(0)} KiB) — restore it with pg_restore`);
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
