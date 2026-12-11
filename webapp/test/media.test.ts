/**
 * The image pipeline (E1).
 *
 * Real images, real WebP encoding, real files on disk — the point of the
 * pipeline is the bytes it produces, and a mock would only assert that the
 * calls written are the calls written.
 *
 * Not checked here: the S3 driver against a live endpoint. This container has
 * no egress to object storage, so its signing is checked for structure and
 * determinism, which is not the same as knowing a bucket accepts it.
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WIDTHS, derivativeKey, extensionFor, mediaKeyPrefix, originalKey, processImage } from "../src/lib/media/derivatives";
import { LocalMediaStorage, signV4 } from "../src/lib/media/storage";
import { imageSource } from "../src/lib/media/urls";

let dir: string;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "geberit-media-"));
});
after(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function pngOf(width: number, height: number): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  return sharp({ create: { width, height, channels: 3, background: { r: 12, g: 74, b: 110 } } }).png().toBuffer();
}

describe("keys", () => {
  test("are derived from the source, so a rerun overwrites rather than duplicates", () => {
    const a = mediaKeyPrefix("https://example.com/a.jpg");
    assert.equal(a, mediaKeyPrefix("https://example.com/a.jpg"));
    assert.notEqual(a, mediaKeyPrefix("https://example.com/b.jpg"));
    assert.match(a, /^[0-9a-f]{12}$/);
  });

  test("a changed source produces a different key, so no cache needs purging", () => {
    assert.notEqual(derivativeKey("https://example.com/a.jpg", 800), derivativeKey("https://example.com/a-v2.jpg", 800));
  });

  test("each width has its own object", () => {
    const keys = WIDTHS.map((w) => derivativeKey("https://example.com/a.jpg", w));
    assert.equal(new Set(keys).size, WIDTHS.length);
    for (const k of keys) assert.match(k, /^media\/[0-9a-f]{12}\/w\d+\.webp$/);
  });

  test("an original keeps a sensible extension, from the type or the URL", () => {
    assert.equal(extensionFor("image/jpeg", "https://x/a"), "jpg");
    assert.equal(extensionFor("image/png; charset=binary", "https://x/a"), "png");
    assert.equal(extensionFor(null, "https://x/a.PNG"), "png");
    assert.equal(extensionFor(null, "https://x/a.jpg?v=2"), "jpg");
    assert.equal(extensionFor(null, "https://x/a"), "bin");
    assert.match(originalKey("https://x/a.jpg", "jpg"), /\/original\.jpg$/);
  });
});

describe("derivatives", () => {
  test("a large source becomes WebP at every width", async () => {
    const processed = await processImage("https://example.com/big.png", await pngOf(2000, 1500), "image/png");
    assert.equal(processed.width, 2000);
    assert.equal(processed.height, 1500);
    assert.deepEqual(processed.derivatives.map((d) => d.width), [...WIDTHS]);
    for (const d of processed.derivatives) {
      // RIFF....WEBP — the actual container, not merely a filename.
      assert.equal(d.body.subarray(0, 4).toString("ascii"), "RIFF");
      assert.equal(d.body.subarray(8, 12).toString("ascii"), "WEBP");
    }
  });

  test("WebP is smaller than the source it replaces — the entire point", async () => {
    const source = await pngOf(1600, 1200);
    const processed = await processImage("https://example.com/big.png", source, "image/png");
    const largest = processed.derivatives.at(-1)!;
    assert.ok(largest.body.byteLength < source.byteLength, `webp ${largest.body.byteLength} vs png ${source.byteLength}`);
  });

  test("a small source is never upscaled", async () => {
    const processed = await processImage("https://example.com/small.png", await pngOf(500, 400), "image/png");
    assert.deepEqual(processed.derivatives.map((d) => d.width), [400]);
  });

  test("a source smaller than every width still gets one derivative", async () => {
    const processed = await processImage("https://example.com/tiny.png", await pngOf(220, 160), "image/png");
    assert.equal(processed.derivatives.length, 1);
    assert.equal(processed.derivatives[0].width, 220);
  });

  test("something that is not an image is refused, not stored", async () => {
    await assert.rejects(() => processImage("https://example.com/x.png", Buffer.from("not an image"), "image/png"));
  });

  test("the derivative really is the requested width, aspect preserved", async () => {
    const { default: sharp } = await import("sharp");
    const processed = await processImage("https://example.com/w.png", await pngOf(2000, 1000), "image/png");
    for (const d of processed.derivatives) {
      const meta = await sharp(d.body).metadata();
      assert.equal(meta.width, d.width);
      assert.equal(meta.height, d.width / 2);
    }
  });
});

describe("local storage", () => {
  test("stores and reads back the exact bytes", async () => {
    const storage = new LocalMediaStorage(dir);
    const body = await pngOf(100, 100);
    await storage.put("media/abc/original.png", body, "image/png");
    assert.equal(await storage.exists("media/abc/original.png"), true);
    assert.deepEqual(await readFile(join(dir, "media/abc/original.png")), body);
    assert.equal(await storage.exists("media/abc/missing.png"), false);
  });

  test("refuses a key that would climb out of the media directory", async () => {
    const storage = new LocalMediaStorage(dir);
    for (const bad of ["../escape.png", "/etc/passwd", "media/../../x", "media/a\0b.png"]) {
      await assert.rejects(() => storage.put(bad, Buffer.from("x"), "image/png"), /Unsafe media key/, `${bad} was accepted`);
    }
  });

  test("the public URL is the key under the media base", () => {
    assert.equal(new LocalMediaStorage(dir).url("media/abc/w800.webp"), "/media/media/abc/w800.webp");
  });
});

describe("what the browser is given", () => {
  const unmirrored = { url: "https://supplier.example/photo.jpg", storageKey: null, mirroredAt: null, width: null, height: null, variants: [] as number[] };

  test("an un-mirrored image is served from its original URL, with no srcset", () => {
    // The whole catalogue's state until the legal question is answered.
    const source = imageSource(unmirrored);
    assert.equal(source.src, "https://supplier.example/photo.jpg");
    assert.equal(source.srcSet, null);
    assert.equal(source.external, true);
  });

  test("a row marked mirrored but with no variants still gets no srcset", () => {
    const source = imageSource({ ...unmirrored, mirroredAt: new Date(), variants: [] });
    assert.equal(source.srcSet, null);
    assert.equal(source.src, unmirrored.url);
  });

  test("a mirrored image offers every derivative, largest as the fallback", () => {
    const url = "https://supplier.example/photo.jpg";
    const source = imageSource({ url, storageKey: "media/abc/original.jpg", mirroredAt: new Date(), width: 2000, height: 1500, variants: [800, 400, 1200] });
    assert.equal(source.external, false);
    assert.equal(source.srcSet, [400, 800, 1200].map((w) => `/media/${derivativeKey(url, w)} ${w}w`).join(", "));
    assert.ok(source.src.endsWith("w1200.webp"));
    assert.equal(source.width, 2000);
  });
});

describe("request signing", () => {
  const base = {
    method: "PUT",
    url: new URL("https://bucket.s3.example.com/media/abc/w800.webp"),
    headers: { "content-type": "image/webp" },
    payload: Buffer.from("hello"),
    region: "auto",
    service: "s3",
    accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY",
    now: new Date("2026-09-08T12:00:00Z"),
  };

  test("produces the header shape S3 expects", () => {
    const h = signV4(base);
    assert.match(h.Authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20260908\/auto\/s3\/aws4_request, SignedHeaders=[a-z0-9;-]+, Signature=[0-9a-f]{64}$/);
    assert.equal(h["x-amz-date"], "20260908T120000Z");
    assert.equal(h["x-amz-content-sha256"], "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  });

  test("signed headers are sorted and include the ones that must be signed", () => {
    const signed = signV4(base).Authorization.match(/SignedHeaders=([^,]+)/)![1].split(";");
    assert.deepEqual(signed, [...signed].sort());
    for (const r of ["host", "x-amz-content-sha256", "x-amz-date"]) assert.ok(signed.includes(r), `${r} not signed`);
  });

  test("is deterministic for identical input", () => {
    assert.equal(signV4(base).Authorization, signV4(base).Authorization);
  });

  test("every input that should change the signature does", () => {
    // A signer ignoring one of its inputs produces a 403 that looks exactly
    // like bad credentials.
    const sig = (o: Partial<typeof base>) => signV4({ ...base, ...o }).Authorization.match(/Signature=([0-9a-f]+)/)![1];
    const original = sig({});
    assert.notEqual(original, sig({ method: "GET" }), "method not signed");
    assert.notEqual(original, sig({ payload: Buffer.from("other") }), "payload not signed");
    assert.notEqual(original, sig({ region: "eu-central-1" }), "region not signed");
    assert.notEqual(original, sig({ secretAccessKey: "different" }), "key not used");
    assert.notEqual(original, sig({ now: new Date("2026-09-09T12:00:00Z") }), "date not signed");
    assert.notEqual(original, sig({ url: new URL("https://bucket.s3.example.com/media/abc/w400.webp") }), "path not signed");
    assert.notEqual(original, sig({ headers: { "content-type": "image/png" } }), "content-type not signed");
  });
});

describe("the mirror will not run without a legal answer", () => {
  function run(args: string[], env: Record<string, string | undefined> = {}) {
    return new Promise<{ code: number; output: string }>((resolve) => {
      const childEnv = { ...process.env, ...env };
      for (const [k, v] of Object.entries(env)) if (v === undefined) delete childEnv[k];
      execFile("npx", ["tsx", "--env-file-if-exists=.env", "scripts/mirror-media.ts", ...args], { env: childEnv, timeout: 120_000 },
        (error, stdout, stderr) => resolve({ code: (error as { code?: number } | null)?.code ?? 0, output: `${stdout}\n${stderr}` }));
    });
  }

  test("refuses with no clearance, even when --confirm is given", async () => {
    const r = await run(["--confirm"], { MEDIA_MIRROR_LEGAL_CLEARANCE: undefined });
    assert.notEqual(r.code, 0, "the mirror ran without clearance");
    assert.match(r.output, /MEDIA_MIRROR_LEGAL_CLEARANCE/);
  });

  test("refuses with clearance but no --confirm", async () => {
    const r = await run([], { MEDIA_MIRROR_LEGAL_CLEARANCE: "granted" });
    assert.notEqual(r.code, 0, "the mirror ran without --confirm");
    assert.match(r.output, /--confirm/);
  });

  test("a value that is not exactly the expected one does not open the gate", async () => {
    for (const value of ["yes", "true", "1", "GRANTED", " granted"]) {
      const r = await run(["--confirm"], { MEDIA_MIRROR_LEGAL_CLEARANCE: value });
      assert.notEqual(r.code, 0, `"${value}" was accepted as clearance`);
    }
  });

  test("--dry-run is always allowed and changes nothing", async () => {
    const r = await run(["--dry-run"], { MEDIA_MIRROR_LEGAL_CLEARANCE: undefined });
    assert.equal(r.code, 0, `dry run failed: ${r.output}`);
    assert.match(r.output, /nothing was fetched, processed or stored/);
  });
});

/**
 * AWS's own worked examples (S3 docs, "Signature Calculations for the
 * Authorization Header", example credentials). The signatures are AWS's; a
 * hand-written signer either reproduces them exactly or is wrong. They cover
 * an extra signed header, an encoded path character, an empty query value
 * and a sorted multi-parameter query.
 */
describe("SigV4 against AWS's published S3 examples", () => {
  const creds = {
    accessKeyId: "AKIAIOSFODNN7EXAMPLE",
    secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    region: "us-east-1",
    service: "s3",
    now: new Date("2013-05-24T00:00:00Z"),
  };
  type Case = { name: string; method: string; url: string; headers: Record<string, string>; payload: string; sig: string };
  const cases: Case[] = [
    { name: "GET object with a Range header", method: "GET", url: "https://examplebucket.s3.amazonaws.com/test.txt",
      headers: { range: "bytes=0-9" }, payload: "",
      sig: "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41" },
    { name: "PUT object, $ in the key, storage class", method: "PUT", url: "https://examplebucket.s3.amazonaws.com/test$file.text",
      headers: { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" }, payload: "Welcome to Amazon S3.",
      sig: "98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd" },
    { name: "GET ?lifecycle (empty query value)", method: "GET", url: "https://examplebucket.s3.amazonaws.com/?lifecycle",
      headers: {}, payload: "",
      sig: "fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543" },
    { name: "list objects (two sorted parameters)", method: "GET", url: "https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J",
      headers: {}, payload: "",
      sig: "34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7" },
  ];
  // The spec, not AWS's examples, fixes these two: parameters are signed in
  // sorted order whatever order they were written in, and runs of spaces in
  // a header value are signed as one. So each must still yield AWS's signature.
  cases.push(
    { ...cases[3], name: "list objects, parameters written in the other order", url: "https://examplebucket.s3.amazonaws.com/?prefix=J&max-keys=2" },
    { ...cases[1], name: "PUT object, a header value with doubled spaces", headers: { date: "Fri,  24 May 2013   00:00:00 GMT", "x-amz-storage-class": "REDUCED_REDUNDANCY" } },
  );
  for (const c of cases) {
    test(c.name, () => {
      const { Authorization } = signV4({
        ...creds, method: c.method, url: new URL(c.url), headers: c.headers, payload: Buffer.from(c.payload),
      });
      assert.equal(Authorization.match(/Signature=([0-9a-f]+)/)![1], c.sig);
    });
  }
});
