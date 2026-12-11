/**
 * Where mirrored media is kept (E1).
 *
 * Two drivers behind one interface, chosen by environment: **local** files
 * under `var/media/` (development and the tests), and any **S3-compatible**
 * store (R2, B2, Spaces, MinIO, S3) for production, with a CDN in front.
 * Neither can put an image in the database, which CLAUDE.md forbids.
 *
 * Stated plainly rather than buried: **the S3 driver's signing has not been
 * exercised against a live endpoint**, because the development container has
 * no egress to object storage. It follows AWS Signature Version 4 as
 * documented, and its structure and determinism are tested, but structure is
 * not proof. One upload against the real bucket is required before relying
 * on it.
 */

import { createHash, createHmac } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export interface MediaStorage {
  /** Store an object. Overwrites, because keys are content-addressed. */
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  /** The public URL a browser should fetch this key from. */
  url(key: string): string;
}

export const LOCAL_MEDIA_DIR = process.env.MEDIA_LOCAL_DIR ?? "var/media";

/** Reject anything that could climb out of the media directory. */
function assertSafeKey(key: string): void {
  if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes("..") || key.startsWith("/")) {
    throw new Error(`Unsafe media key: ${JSON.stringify(key)}`);
  }
}

// ── Local ────────────────────────────────────────────────────────────────────

export class LocalMediaStorage implements MediaStorage {
  private readonly root: string;

  constructor(dir: string = LOCAL_MEDIA_DIR, private readonly publicBase: string = "/media") {
    // Absolute and resolved once: a relative path built per call defeats the
    // bundler's static tracing and pulls the whole project into the standalone
    // output the Dockerfile ships. The path is runtime-configurable by design,
    // hence the documented opt-out.
    this.root = resolve(/*turbopackIgnore: true*/ process.cwd(), dir);
  }

  async put(key: string, body: Buffer, _contentType?: string): Promise<void> {
    // This driver carries the type in the key's extension; the route that
    // serves these files maps it back.
    void _contentType;
    assertSafeKey(key);
    const path = join(this.root, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  async exists(key: string): Promise<boolean> {
    assertSafeKey(key);
    try {
      await access(join(this.root, key));
      return true;
    } catch {
      return false;
    }
  }

  async read(key: string): Promise<Buffer> {
    assertSafeKey(key);
    return readFile(join(/*turbopackIgnore: true*/ this.root, key));
  }

  url(key: string): string {
    assertSafeKey(key);
    return `${this.publicBase}/${key}`;
  }
}

// ── S3-compatible ────────────────────────────────────────────────────────────

export interface S3Config {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Public base for reads — the CDN in front of the bucket. */
  publicBase: string;
  /** Path-style addressing, which MinIO and some S3 clones require. */
  forcePathStyle?: boolean;
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

/**
 * AWS Signature Version 4, as documented. Exported so it can be tested on its
 * own: a signer is exactly the code where one wrong character produces a 403
 * that looks like a credentials problem.
 */
export function signV4(params: {
  method: string;
  url: URL;
  headers: Record<string, string>;
  payload: Buffer;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  now: Date;
}): Record<string, string> {
  const { method, url, region, service, accessKeyId, secretAccessKey, now } = params;
  const amzDate = now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = createHash("sha256").update(params.payload).digest("hex");

  const headers: Record<string, string> = {
    ...params.headers,
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };

  // Lower-cased names, sorted; values trimmed with inner whitespace collapsed.
  const names = Object.keys(headers).map((h) => h.toLowerCase()).sort();
  const lowered = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, " ")])
  );
  const canonicalHeaders = names.map((h) => `${h}:${lowered[h]}\n`).join("");
  const signedHeaders = names.join(";");

  // Each path segment encoded, separators left alone.
  const canonicalUri = url.pathname
    .split("/")
    .map((seg) => encodeURIComponent(seg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`))
    .join("/");

  const canonicalQuery = [...url.searchParams.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const canonicalRequest = [method.toUpperCase(), canonicalUri || "/", canonicalQuery, canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, createHash("sha256").update(canonicalRequest, "utf8").digest("hex")].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), region), service), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");

  return {
    ...headers,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export class S3MediaStorage implements MediaStorage {
  constructor(private readonly config: S3Config) {}

  private objectUrl(key: string): URL {
    const base = new URL(this.config.endpoint);
    if (this.config.forcePathStyle) {
      base.pathname = `/${this.config.bucket}/${key}`;
    } else {
      base.host = `${this.config.bucket}.${base.host}`;
      base.pathname = `/${key}`;
    }
    return base;
  }

  private sign(method: string, url: URL, headers: Record<string, string>, payload: Buffer) {
    return signV4({
      method, url, headers, payload,
      region: this.config.region,
      service: "s3",
      accessKeyId: this.config.accessKeyId,
      secretAccessKey: this.config.secretAccessKey,
      now: new Date(),
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertSafeKey(key);
    const url = this.objectUrl(key);
    const headers = this.sign("PUT", url, {
      "content-type": contentType,
      "content-length": String(body.byteLength),
      // Keys change when content does, so a stale cache is impossible.
      "cache-control": "public, max-age=31536000, immutable",
    }, body);
    const response = await fetch(url, { method: "PUT", headers, body: new Uint8Array(body) });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`PUT ${key} failed: ${response.status} ${detail.slice(0, 300)}`);
    }
  }

  async exists(key: string): Promise<boolean> {
    assertSafeKey(key);
    const url = this.objectUrl(key);
    const response = await fetch(url, { method: "HEAD", headers: this.sign("HEAD", url, {}, Buffer.alloc(0)) });
    return response.ok;
  }

  url(key: string): string {
    assertSafeKey(key);
    return `${this.config.publicBase.replace(/\/$/, "")}/${key}`;
  }
}

/** Local unless S3_ENDPOINT is set; half-configured S3 refuses at start. */
export function mediaStorage(): MediaStorage {
  const endpoint = process.env.S3_ENDPOINT;
  if (!endpoint) return new LocalMediaStorage();

  const required = {
    S3_REGION: process.env.S3_REGION,
    S3_BUCKET: process.env.S3_BUCKET,
    S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY,
  };
  const missing = Object.entries(required).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length > 0) {
    // Half-configured storage fails mid-mirror; refuse up front instead.
    throw new Error(`S3_ENDPOINT is set but ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} missing`);
  }
  return new S3MediaStorage({
    endpoint,
    region: required.S3_REGION!,
    bucket: required.S3_BUCKET!,
    accessKeyId: required.S3_ACCESS_KEY_ID!,
    secretAccessKey: required.S3_SECRET_ACCESS_KEY!,
    publicBase: process.env.MEDIA_CDN_URL ?? `${endpoint.replace(/\/$/, "")}/${required.S3_BUCKET}`,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "1",
  });
}
