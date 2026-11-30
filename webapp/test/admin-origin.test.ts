import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAdminWrite } from "../src/lib/admin-origin";

const base = { method: "POST", origin: null, secFetchSite: null, host: "shop.example", siteUrl: "https://shop.example", contentType: "application/json", contentLength: "20" };

test("reads are never refused", () => {
  assert.deepEqual(checkAdminWrite({ ...base, method: "GET", origin: "https://evil.example", contentType: "text/plain" }), { ok: true });
});

test("a foreign Origin, an unreadable one, or the browser's cross-site marker is refused", () => {
  assert.equal(checkAdminWrite({ ...base, origin: "https://evil.example" }).ok, false);
  assert.equal(checkAdminWrite({ ...base, origin: "https://shop.example.evil.example" }).ok, false);
  assert.equal(checkAdminWrite({ ...base, origin: "null" }).ok, false);
  assert.equal(checkAdminWrite({ ...base, secFetchSite: "cross-site" }).ok, false);
});

test("our own Origin passes — by Host, or by SITE_URL when a proxy rewrote Host", () => {
  assert.deepEqual(checkAdminWrite({ ...base, origin: "https://shop.example" }), { ok: true });
  assert.deepEqual(checkAdminWrite({ ...base, origin: "https://shop.example", host: "web:3000" }), { ok: true });
  assert.deepEqual(checkAdminWrite({ ...base, origin: "http://127.0.0.1:3000", host: "127.0.0.1:3000" }), { ok: true });
});

test("a body must be JSON; an empty write needs no type", () => {
  const r = checkAdminWrite({ ...base, contentType: "text/plain" });
  assert.equal(r.ok, false);
  assert.equal(!r.ok && r.status, 415);
  assert.equal(checkAdminWrite({ ...base, contentType: "application/x-www-form-urlencoded" }).ok, false);
  assert.deepEqual(checkAdminWrite({ ...base, contentType: null, contentLength: "0" }), { ok: true });
  assert.deepEqual(checkAdminWrite({ ...base, contentType: "application/json; charset=utf-8" }), { ok: true });
});

test("no Origin at all is not a browser's cross-site request", () => {
  assert.deepEqual(checkAdminWrite(base), { ok: true });
});
