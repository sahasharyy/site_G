import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decryptBackup, encryptBackup, generateBackupKeys, BackupCryptoError } from "../src/lib/ops/backup-crypto";
import { offsiteConfigFromEnv, uploadOffsite, type OffsiteConfig } from "../src/lib/ops/offsite";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";
import { startFakeS3 } from "./helpers/fake-s3.mjs";

const keys = generateBackupKeys();

describe("backup encryption", () => {
  const plain = Buffer.from("PGDMP… Олександра, +380671234567".repeat(500));

  test("round-trips with the private key, and is not readable without it", () => {
    const sealed = encryptBackup(plain, keys.publicKey);
    assert.ok(!sealed.includes(Buffer.from("+380671234567")), "plaintext visible in the encrypted file");
    assert.deepEqual(decryptBackup(sealed, keys.privateKey), plain);
  });

  test("another key, a flipped byte, or a cut file is refused in words", () => {
    const sealed = encryptBackup(plain, keys.publicKey);
    assert.throws(() => decryptBackup(sealed, generateBackupKeys().privateKey), /does not open this backup/);
    const flipped = Buffer.from(sealed);
    flipped[flipped.length - 100] ^= 1;
    assert.throws(() => decryptBackup(flipped, keys.privateKey), /damaged or truncated/);
    assert.throws(() => decryptBackup(sealed.subarray(0, sealed.length - 40), keys.privateKey), BackupCryptoError);
    assert.throws(() => decryptBackup(Buffer.from("PGDMP plain dump"), keys.privateKey), /GBK1/);
  });
});

describe("sending it off the server", () => {
  let dir: string;
  let s3: { server: import("node:http").Server; port: number };
  let liar: { server: import("node:http").Server; port: number };
  const cfg = (port: number): OffsiteConfig => ({
    endpoint: `http://127.0.0.1:${port}`, region: "auto", bucket: "backups", accessKeyId: "id", secretAccessKey: "secret", forcePathStyle: true, prefix: "geberit/",
  });

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "fake-s3-"));
    s3 = await startFakeS3({ dir });
    liar = await startFakeS3({ dir, badEtag: true });
  });
  after(async () => {
    s3.server.close();
    liar.server.close();
    await rm(dir, { recursive: true, force: true });
  });

  test("the store receives exactly the bytes, and says so", async () => {
    const body = encryptBackup(Buffer.from("dump"), keys.publicKey);
    const sent = await uploadOffsite(cfg(s3.port), "geberit-20261130T000000Z.dump.enc", body);
    assert.equal(sent.key, "geberit/geberit-20261130T000000Z.dump.enc");
    assert.deepEqual(await readFile(join(dir, "backups", sent.key)), body);
  });

  test("a store whose ETag does not match is not taken at its word", async () => {
    await assert.rejects(uploadOffsite(cfg(liar.port), "x.enc", Buffer.from("abc")), /not confirmed/);
  });

  test("a refusal is an error, and odd names never reach the URL", async () => {
    const refusing = (async () => new Response("AccessDenied", { status: 403 })) as unknown as typeof fetch;
    await assert.rejects(uploadOffsite(cfg(s3.port), "x.enc", Buffer.from("a"), refusing), /403/);
    await assert.rejects(uploadOffsite(cfg(s3.port), "../escape.enc", Buffer.from("a")), /unsafe/);
  });

  test("half a configuration is refused up front", () => {
    assert.equal(offsiteConfigFromEnv({} as NodeJS.ProcessEnv), null);
    assert.throws(() => offsiteConfigFromEnv({ BACKUP_S3_ENDPOINT: "https://x" } as unknown as NodeJS.ProcessEnv), /missing/);
  });
});

describe("npm run backup:db, end to end, to a store elsewhere", () => {
  let db: TestDatabase;
  let work: string;
  let s3: { server: import("node:http").Server; port: number };
  before(async () => {
    db = await createTestDatabase("geberit_test_offsite");
    await db.prisma.setting.create({ data: { key: "eur_rate", value: "45" } });
    work = await mkdtemp(join(tmpdir(), "offsite-"));
    await writeFile(join(work, "public.pem"), keys.publicKey);
    s3 = await startFakeS3({ dir: join(work, "store") });
  });
  after(async () => {
    s3.server.close();
    await rm(work, { recursive: true, force: true });
    await db.drop();
  });

  const run = (env: Record<string, string>) =>
    new Promise<{ code: number; out: string }>((resolve) =>
      execFile("npx", ["tsx", "scripts/backup-db.ts"], { env: { ...process.env, DATABASE_URL: db.url, BACKUP_DIR: join(work, "local"), ...env }, timeout: 120_000 },
        (e, stdout, stderr) => resolve({ code: (e as { code?: number } | null)?.code ?? 0, out: `${stdout}${stderr}` })));

  const store = {
    BACKUP_S3_ENDPOINT: "", BACKUP_S3_BUCKET: "backups", BACKUP_S3_ACCESS_KEY_ID: "id", BACKUP_S3_SECRET_ACCESS_KEY: "secret", BACKUP_S3_FORCE_PATH_STYLE: "1", BACKUP_S3_PREFIX: "shop/",
  };

  test("the verified dump arrives encrypted, and decrypts to exactly the local dump", async () => {
    const r = await run({ ...store, BACKUP_S3_ENDPOINT: `http://127.0.0.1:${s3.port}`, BACKUP_PUBLIC_KEY_FILE: join(work, "public.pem") });
    assert.equal(r.code, 0, r.out);
    // The name carries a random part, so an attacker who can only write cannot
    // aim at an existing copy (threat assessment).
    const sentName = r.out.match(/off the server: backups\/shop\/(geberit-\d{8}T\d{6}Z-[0-9a-f]{16}\.dump\.enc)/)?.[1];
    assert.ok(sentName, r.out);
    const [local] = await readdir(join(work, "local"));
    assert.ok(sentName.startsWith(local.replace(/\.dump$/, "-")), `${sentName} is not named after ${local}`);
    const remote = await readFile(join(work, "store", "backups", "shop", sentName));
    assert.deepEqual(decryptBackup(remote, keys.privateKey), await readFile(join(work, "local", local)));
  });

  test("a store without a key is refused before anything is dumped", async () => {
    const r = await run({ ...store, BACKUP_S3_ENDPOINT: `http://127.0.0.1:${s3.port}` });
    assert.notEqual(r.code, 0);
    assert.match(r.out, /never sent unencrypted/);
  });
});
