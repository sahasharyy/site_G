/**
 * Sending an encrypted dump off the server, to S3-compatible storage (R2, B2,
 * S3, MinIO). Signed with the same Signature V4 code as media, which
 * reproduces AWS's published signatures (test/media.test.ts).
 *
 * The credentials should be able to write and nothing else. Delivery is
 * proven without reading back: a single-part PUT answers with an ETag that is
 * the MD5 of what the store received, and it is compared with the MD5 of what
 * was sent. Old copies are removed by the bucket's own lifecycle rule, not by
 * this server — a compromised server cannot delete them.
 */

import { createHash } from "node:crypto";
import { signV4 } from "@/lib/media/storage";

export interface OffsiteConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  /** Key prefix inside the bucket, e.g. "geberit/". */
  prefix: string;
}

/** From BACKUP_S3_*; null when off; an error when half-configured. */
export function offsiteConfigFromEnv(env: NodeJS.ProcessEnv = process.env): OffsiteConfig | null {
  if (!env.BACKUP_S3_ENDPOINT) return null;
  const need = ["BACKUP_S3_BUCKET", "BACKUP_S3_ACCESS_KEY_ID", "BACKUP_S3_SECRET_ACCESS_KEY"].filter((k) => !env[k]);
  if (need.length) throw new Error(`BACKUP_S3_ENDPOINT is set but ${need.join(", ")} missing`);
  return {
    endpoint: env.BACKUP_S3_ENDPOINT,
    region: env.BACKUP_S3_REGION || "auto",
    bucket: env.BACKUP_S3_BUCKET!,
    accessKeyId: env.BACKUP_S3_ACCESS_KEY_ID!,
    secretAccessKey: env.BACKUP_S3_SECRET_ACCESS_KEY!,
    forcePathStyle: env.BACKUP_S3_FORCE_PATH_STYLE === "1",
    prefix: env.BACKUP_S3_PREFIX ?? "",
  };
}

function objectUrl(c: OffsiteConfig, key: string): URL {
  const url = new URL(c.endpoint);
  if (c.forcePathStyle) url.pathname = `/${c.bucket}/${key}`;
  else {
    url.host = `${c.bucket}.${url.host}`;
    url.pathname = `/${key}`;
  }
  return url;
}

export async function uploadOffsite(
  c: OffsiteConfig,
  name: string,
  body: Buffer,
  fetchImpl: typeof fetch = fetch
): Promise<{ key: string; bytes: number; md5: string }> {
  if (!/^[\w.-]+$/.test(name)) throw new Error(`unsafe object name: ${name}`);
  const key = `${c.prefix}${name}`;
  const url = objectUrl(c, key);
  const md5 = createHash("md5").update(body).digest();
  const headers = signV4({
    method: "PUT",
    url,
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(body.byteLength),
      // The store rejects the upload outright if the bytes arrive changed.
      "content-md5": md5.toString("base64"),
    },
    payload: body,
    region: c.region,
    service: "s3",
    accessKeyId: c.accessKeyId,
    secretAccessKey: c.secretAccessKey,
    now: new Date(),
  });
  let res: Response;
  try {
    res = await fetchImpl(url, { method: "PUT", headers, body: new Uint8Array(body) });
  } catch (error) {
    // fetch says only "fetch failed"; the reason is in the cause.
    const cause = (error as { cause?: { code?: string; message?: string } }).cause;
    throw new Error(`Upload of ${key} to ${url.host} failed: ${cause?.code ?? cause?.message ?? (error as Error).message}`);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Upload of ${key} failed: ${res.status} ${detail.slice(0, 300)}`);
  }
  const etag = (res.headers.get("etag") ?? "").replace(/"/g, "").toLowerCase();
  if (etag !== md5.toString("hex")) {
    throw new Error(`Upload of ${key} not confirmed: the store reports ETag "${etag}", the file's MD5 is ${md5.toString("hex")}`);
  }
  return { key, bytes: body.byteLength, md5: etag };
}
