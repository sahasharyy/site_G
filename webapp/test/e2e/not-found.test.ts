/**
 * 404s are real pages (QA M6): in the reader's language, server-rendered —
 * readable with JavaScript off — and with a way forward.
 *
 * Next 16 renders notFound() from a page under a root layout as an empty
 * shell and draws the 404 with JavaScript; these are checked on the raw HTML
 * for that reason.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

const cases: [string, string, RegExp][] = [
  ["/uk/product/no-such-product", "uk", /Сторінку не знайдено/],
  ["/en/product/no-such-product", "en", /Page not found/],
  ["/ru/category/no-such-category", "ru", /Страница не найдена/],
  ["/uk/no/such/page", "uk", /Сторінку не знайдено/],
  ["/de/catalog", "uk", /Сторінку не знайдено/],
];

for (const [path, lang, title] of cases) {
  test(`${path}: 404, in ${lang}, rendered on the server, with a search`, async () => {
    const res = await fetch(BASE + path, { redirect: "manual" });
    assert.equal(res.status, 404);
    const html = await res.text();
    assert.doesNotMatch(html, /id="__next_error__"/, "an empty shell, drawn only by JavaScript");
    assert.match(html, new RegExp(`<html[^>]*lang="${lang}"`));
    assert.match(html, title);
    assert.match(html, /role="search"/, "no way forward from the 404");
    assert.match(html, new RegExp(`href="/${lang}/catalog"`));
    assert.match(html, /<meta name="robots" content="noindex/);
  });
}

test("a product that exists is not caught by the 404 check", async () => {
  const sitemap = await (await fetch(`${BASE}/sitemap/uk.xml`)).text();
  const product = sitemap.match(/<loc>[^<]*(\/uk\/product\/[^<]+)<\/loc>/)![1];
  assert.equal((await fetch(BASE + product)).status, 200);
});
