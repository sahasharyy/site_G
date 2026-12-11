// A minimal S3 stand-in for tests and CI: path-style PUT only. Stores objects
// under a directory, checks Content-MD5 against the body as S3 does, answers
// with the MD5 ETag. FAKE_S3_BAD_ETAG=1 makes it lie, to test verification.
import http from "node:http";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export function startFakeS3({ dir, port = 0, badEtag = false }) {
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      if (req.method !== "PUT") { res.writeHead(405).end(); return; }
      if (!/^AWS4-HMAC-SHA256 Credential=/.test(req.headers.authorization ?? "")) { res.writeHead(403).end("unsigned"); return; }
      const md5 = createHash("md5").update(body);
      const md5b64 = md5.copy().digest("base64");
      if (req.headers["content-md5"] && req.headers["content-md5"] !== md5b64) { res.writeHead(400).end("BadDigest"); return; }
      const path = join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname));
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, body);
      res.writeHead(200, { ETag: `"${badEtag ? "0".repeat(32) : md5.digest("hex")}"` }).end();
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, port: server.address().port })));
}

if (process.argv[1]?.endsWith("fake-s3.mjs")) {
  const [dir, port] = process.argv.slice(2);
  startFakeS3({ dir, port: Number(port) || 9000, badEtag: process.env.FAKE_S3_BAD_ETAG === "1" }).then(({ port: p }) =>
    console.log(`fake S3 on 127.0.0.1:${p}, storing in ${dir}`));
}
