/**
 * Fetching a manufacturer's image for mirroring — from the public internet
 * only (threat assessment).
 *
 * The address comes from an imported media file, which any editor can upload.
 * A plain fetch() would go wherever it pointed: the search service and the
 * database on the server's own network, the cloud provider's metadata service
 * at 169.254.169.254, a router's admin page. So:
 *
 *   - only http: and https:;
 *   - the host's address is checked **at connect time** (the `lookup` hook),
 *     so a name that resolves to a public address when checked and a private
 *     one when connected (DNS rebinding) is still refused;
 *   - redirects are followed by hand, each hop checked the same way;
 *   - a size and a time limit, so a 10 GB "image" or a server that never
 *     answers cannot hold the mirroring run.
 */

import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const MAX_REDIRECTS = 3;

export class SourceRefused extends Error {}

/** Whether an IP address belongs to the public internet. */
export function isPublicAddress(address: string): boolean {
  const v = isIP(address);
  if (v === 4) return isPublicV4(address);
  if (v !== 6) return false;
  const a = address.toLowerCase();
  const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPublicV4(mapped[1]);
  if (a === "::" || a === "::1") return false;
  const first = Number.parseInt(a.split(":")[0] || "0", 16);
  if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
  if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link local
  if ((first & 0xff00) === 0xff00) return false; // ff00::/8 multicast
  if (a.startsWith("64:ff9b:")) return false; // NAT64 — reaches IPv4 behind it
  if (a.startsWith("2001:db8:")) return false; // documentation
  return true;
}

function isPublicV4(address: string): boolean {
  const [a, b] = address.split(".").map(Number);
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0) return false; // IETF protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}

type Allow = (address: string) => boolean;

/** dns.lookup, refusing any answer the `allow` rule does not accept. */
const checkedLookup = (allow: Allow) => (
  hostname: string,
  options: object,
  callback: (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void
): void => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "");
    const list = addresses as LookupAddress[];
    const blocked = list.find((x) => !allow(x.address));
    if (blocked || list.length === 0) {
      return callback(new SourceRefused(`${hostname} resolves to ${blocked?.address ?? "nothing"}, not a public address`), "");
    }
    if ((options as { all?: boolean }).all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

export interface FetchedSource {
  body: Buffer;
  contentType: string | null;
}

/**
 * GET a public http(s) URL, following at most a few checked redirects.
 * `allow` is the address rule — public addresses; the tests narrow it.
 */
export async function fetchPublicSource(
  url: string,
  { allow = isPublicAddress, hops = 0 }: { allow?: Allow; hops?: number } = {}
): Promise<FetchedSource> {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new SourceRefused(`not a URL: ${url}`);
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    throw new SourceRefused(`only http and https are fetched, not ${target.protocol}`);
  }
  // A literal address skips the lookup hook, so it is checked here.
  const literal = target.hostname.replace(/^\[|\]$/g, "");
  if (isIP(literal) && !allow(literal)) {
    throw new SourceRefused(`${literal} is not a public address`);
  }

  const client = target.protocol === "https:" ? https : http;
  const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
    const req = client.get(target, { lookup: checkedLookup(allow) as never, timeout: TIMEOUT_MS }, resolve);
    req.on("timeout", () => req.destroy(new SourceRefused(`no answer from ${target.host} in ${TIMEOUT_MS / 1000} s`)));
    req.on("error", reject);
  });

  const status = response.statusCode ?? 0;
  if (status >= 300 && status < 400 && response.headers.location) {
    response.resume();
    if (hops >= MAX_REDIRECTS) throw new SourceRefused(`more than ${MAX_REDIRECTS} redirects from ${url}`);
    return fetchPublicSource(new URL(response.headers.location, target).toString(), { allow, hops: hops + 1 });
  }
  if (status < 200 || status >= 300) {
    response.resume();
    throw new Error(`GET ${url} → ${status}`);
  }

  const declared = Number(response.headers["content-length"] ?? 0);
  if (declared > MAX_SOURCE_BYTES) {
    response.destroy();
    throw new SourceRefused(`${url} is ${declared} bytes; the limit is ${MAX_SOURCE_BYTES}`);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    size += (chunk as Buffer).length;
    if (size > MAX_SOURCE_BYTES) {
      response.destroy();
      throw new SourceRefused(`${url} is larger than ${MAX_SOURCE_BYTES} bytes`);
    }
    chunks.push(chunk as Buffer);
  }
  const type = response.headers["content-type"];
  return { body: Buffer.concat(chunks), contentType: typeof type === "string" ? type : null };
}
