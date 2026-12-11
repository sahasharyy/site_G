/**
 * Threat assessment: the checks that keep what an editor or a stranger types
 * from reaching places it should not.
 */
import { test, describe, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";

import { fetchPublicSource, isPublicAddress, MAX_SOURCE_BYTES } from "../src/lib/media/fetch-source";
import { isWebUrl } from "../src/lib/import/validate";
import { validateImport } from "../src/lib/import";

describe("media links are web addresses", () => {
  test("http and https pass", () => {
    assert.ok(isWebUrl("https://cdn.example.com/a.pdf"));
    assert.ok(isWebUrl("http://example.com/a.webp"));
  });
  test("script, data, file and relative links do not", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,<b>x</b>", "file:///etc/passwd", "/media/x.webp", "ftp://example.com/x", "https://"]) {
      assert.equal(isWebUrl(bad), false, bad);
    }
  });
});

describe("the import gateway refuses a media link that is not a web address", () => {
  test("a javascript: manual link is a rejected row, with its reason", () => {
    const csv = `\ufeff"article";"url";"sort_order";"type"\r\n"111.300.00.5";"javascript:alert(document.cookie)";"1";"manual"\r\n"111.300.00.5";"https://cdn.example.com/m.pdf";"2";"manual"\r\n"#EOF";2\r\n`;
    const result = validateImport("media", Buffer.from(csv), { knownArticles: ["111.300.00.5"] });
    assert.equal(result.rowsAccepted, 1);
    assert.ok(result.issues.some((i) => i.code === "url_not_http"), JSON.stringify(result.issues));
  });
});

describe("mirroring fetches from the public internet only", () => {
  test("private, loopback, link-local and metadata addresses are not public", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fc00::1", "fd12::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1"]) {
      assert.equal(isPublicAddress(a), false, a);
    }
    for (const a of ["8.8.8.8", "172.32.0.1", "193.0.14.129", "2a00:1450:4001::1", "::ffff:8.8.8.8"]) {
      assert.equal(isPublicAddress(a), true, a);
    }
  });

  test("a name or literal pointing inside is refused before anything is sent", async () => {
    for (const url of ["http://127.0.0.1:7700/keys", "http://169.254.169.254/latest/meta-data/", "http://[::1]/", "http://localhost/", "file:///etc/passwd", "gopher://example.com/"]) {
      await assert.rejects(fetchPublicSource(url), /not a public address|only http and https|resolves to/, url);
    }
  });

  // A local server stands in for the internet; the address rule is narrowed to
  // let 127.0.0.1 count as "public" and nothing else.
  const onlyLoopback4 = (a: string) => a === "127.0.0.1";
  let base = "";
  const server = http.createServer((req, res) => {
    if (req.url === "/image") return res.end(Buffer.from("fake-image"));
    if (req.url === "/to-inside") { res.writeHead(302, { location: "http://[::1]:9/secret" }); return res.end(); }
    if (req.url === "/loop") { res.writeHead(302, { location: "/loop" }); return res.end(); }
    if (req.url === "/huge") { res.writeHead(200, { "content-length": String(MAX_SOURCE_BYTES + 1) }); return res.end(); }
    res.writeHead(404).end();
  });
  after(() => server.close());

  test("an allowed address is fetched", async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const got = await fetchPublicSource(`${base}/image`, { allow: onlyLoopback4 });
    assert.equal(got.body.toString(), "fake-image");
  });

  test("a redirect inside is refused, and so are endless redirects and oversized files", async () => {
    await assert.rejects(fetchPublicSource(`${base}/to-inside`, { allow: onlyLoopback4 }), /not a public address/);
    await assert.rejects(fetchPublicSource(`${base}/loop`, { allow: onlyLoopback4 }), /redirects/);
    await assert.rejects(fetchPublicSource(`${base}/huge`, { allow: onlyLoopback4 }), /the limit is/);
  });
});
