/**
 * Localisation over HTTP (C3).
 *
 * The rule being checked is narrow and consequential: the language is decided
 * by the path prefix and by nothing else. No Accept-Language, no geolocation,
 * no cookie. Redirecting a crawler to a language it did not ask for is a
 * documented way to fall out of an index, so the tests send hostile
 * Accept-Language headers and assert that nothing moves.
 */

import { test, describe, before } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const LOCALES = ["uk", "en", "ru"] as const;

/** A product with English but deliberately no Russian name. */
const NO_RUSSIAN = "242-997-00-1-membrannyi-klapan-typu-242";
const ALL_THREE = "115-770-si-5-sigma20-klavisha-zmyvu-bilyi";

async function get(path: string, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}${path}`, { headers, redirect: "manual" });
  return { status: res.status, location: res.headers.get("location"), html: await res.text() };
}
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

before(async () => {
  try {
    await fetch(`${BASE}/uk`);
  } catch {
    throw new Error(`Nothing is listening on ${BASE}. Start the app: npm run build && npm run start`);
  }
});

describe("the prefix decides the language, and only the prefix", () => {
  test("each locale serves its own language", async () => {
    const uk = text((await get(`/uk/product/${ALL_THREE}`)).html);
    const en = text((await get(`/en/product/${ALL_THREE}`)).html);
    const ru = text((await get(`/ru/product/${ALL_THREE}`)).html);

    assert.match(uk, /клавіша змиву/, "Ukrainian page");
    assert.match(en, /flush plate/, "English page");
    assert.match(ru, /клавиша смыва/, "Russian page");
    assert.notEqual(uk, en);
    assert.notEqual(en, ru);
  });

  test("Accept-Language does not move anyone", async () => {
    for (const header of ["en-GB,en;q=0.9", "ru-RU,ru;q=0.9", "de-DE"]) {
      const res = await get("/uk/catalog", { "accept-language": header });
      assert.equal(res.status, 200, `Accept-Language: ${header} produced ${res.status}`);
      assert.equal(res.location, null, "a language header must never cause a redirect");
      assert.match(res.html, /<html lang="uk"/, `Accept-Language: ${header} changed the page language`);
    }
  });

  test("html lang matches the prefix", async () => {
    for (const l of LOCALES) {
      const { html } = await get(`/${l}/catalog`);
      assert.match(html, new RegExp(`<html lang="${l}"`), `${l} page has the wrong lang attribute`);
    }
  });

  test("the bare root goes to Ukrainian, permanently and unconditionally", async () => {
    const res = await get("/", { "accept-language": "en-GB,en;q=0.9" });
    assert.equal(res.status, 308);
    assert.match(String(res.location), /\/uk$/, "the root must land on the canonical locale regardless of headers");
  });

  test("an unknown prefix is a 404, not a guess", async () => {
    assert.equal((await get("/de/catalog")).status, 404);
    assert.equal((await get("/xx")).status, 404);
  });
});

describe("hreflang", () => {
  const alternates = (html: string) =>
    Object.fromEntries(
      [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)" href="([^"]+)"\/>/g)].map((m) => [m[1], m[2]])
    );

  test("all three plus x-default, on every locale of a page", async () => {
    for (const l of LOCALES) {
      const alt = alternates((await get(`/${l}/catalog`)).html);
      assert.deepEqual(Object.keys(alt).sort(), ["en", "ru", "uk", "x-default"], `${l} page`);
      assert.ok(alt["x-default"].endsWith("/uk/catalog"), "x-default must be the canonical Ukrainian URL");
    }
  });

  test("they are mutual — each page points at the others and at itself", async () => {
    const fromUk = alternates((await get("/uk/catalog")).html);
    const fromEn = alternates((await get("/en/catalog")).html);
    const fromRu = alternates((await get("/ru/catalog")).html);
    assert.deepEqual(fromEn, fromUk, "the alternates must agree whichever page you arrive on");
    assert.deepEqual(fromRu, fromUk);
    for (const l of LOCALES) assert.ok(fromUk[l].endsWith(`/${l}/catalog`));
  });

  test("a product page carries them too, pointing at the same product", async () => {
    const alt = alternates((await get(`/en/product/${ALL_THREE}`)).html);
    for (const l of LOCALES) assert.ok(alt[l].endsWith(`/${l}/product/${ALL_THREE}`), `${l}: ${alt[l]}`);
  });

  test("canonical is the page's own locale, not the default", async () => {
    const { html } = await get("/en/catalog");
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"\/>/)?.[1];
    assert.ok(canonical?.endsWith("/en/catalog"), `canonical was ${canonical}`);
  });
});

describe("a missing translation falls back, never to blank", () => {
  test("a product with no Russian name shows the Ukrainian one", async () => {
    const ru = text((await get(`/ru/product/${NO_RUSSIAN}`)).html);
    const uk = text((await get(`/uk/product/${NO_RUSSIAN}`)).html);
    assert.match(ru, /мембранний клапан типу 242/, "the Russian page should fall back to the Ukrainian name");
    assert.match(uk, /мембранний клапан типу 242/);
    // And the English one, which does exist, is used.
    const en = text((await get(`/en/product/${NO_RUSSIAN}`)).html);
    assert.match(en, /Diaphragm valve type 242/);
  });

  test("the fallback page is a real page, not an empty shell", async () => {
    const { status, html } = await get(`/ru/product/${NO_RUSSIAN}`);
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /242\.997\.00\.1/, "the article must still be there");
    assert.match(t, /₴/, "and the price");
  });
});

describe("sitemaps", () => {
  test("one per locale, each containing only its own", async () => {
    for (const l of LOCALES) {
      const { status, html } = await get(`/sitemap/${l}.xml`);
      assert.equal(status, 200);
      const locs = [...html.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
      assert.ok(locs.length > 3, `${l} sitemap looks empty`);
      const wrong = locs.filter((u) => !new URL(u).pathname.startsWith(`/${l}/`) && new URL(u).pathname !== `/${l}`);
      assert.deepEqual(wrong, [], `${l} sitemap contains URLs of another locale`);
    }
  });

  test("the three sitemaps cover the same pages", async () => {
    const paths = async (l: string) =>
      [...(await get(`/sitemap/${l}.xml`)).html.matchAll(/<loc>([^<]+)<\/loc>/g)]
        .map((m) => new URL(m[1]).pathname.replace(`/${l}`, ""))
        .sort();
    assert.deepEqual(await paths("en"), await paths("uk"));
    assert.deepEqual(await paths("ru"), await paths("uk"));
  });

  test("robots points at all three and keeps crawlers out of admin", async () => {
    const { html } = await get("/robots.txt");
    for (const l of LOCALES) assert.match(html, new RegExp(`Sitemap:.*/sitemap/${l}\\.xml`));
    assert.match(html, /Disallow: \/admin/);
    assert.match(html, /Disallow: \/api/);
  });
});
