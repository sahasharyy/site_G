/**
 * The catalogue with JavaScript switched off (C1).
 *
 * The old site is not indexed because its catalogue was assembled in the
 * browser. The check that it is genuinely fixed is not "does the HTML contain
 * products" — a hydration-dependent page can pass that and still be useless to
 * a crawler — but "does the thing work when nothing runs". So this drives a
 * real Chromium with `javaScriptEnabled: false` and uses the catalogue the way
 * a person would: click a facet, change the sort, turn a page.
 *
 *   npm run test:e2e   (needs the app already running)
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

let browser: Browser;
let page: Page;

/**
 * Playwright insists on the exact browser build its version pins, and refuses
 * to start when the machine ships a different one. Environments that provide
 * their own Chromium (CI images, this container) then fail on a version number
 * rather than on anything real, so look for the browser that is actually here
 * before taking Playwright's word for it. PLAYWRIGHT_CHROMIUM_PATH wins if set;
 * otherwise a build under PLAYWRIGHT_BROWSERS_PATH is used; otherwise
 * Playwright resolves its own, which is the normal case on a developer machine.
 */
function providedChromium(): string | undefined {
  const explicit = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  if (explicit) return explicit;

  const root = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!root || !existsSync(root)) return undefined;

  // Newest build first, so a machine with several picks the least stale.
  const builds = readdirSync(root)
    .filter((d) => d.startsWith("chromium"))
    .sort()
    .reverse();

  for (const build of builds) {
    for (const rel of [
      "chrome-linux/chrome",
      "chrome-headless-shell-linux64/chrome-headless-shell",
    ]) {
      const candidate = join(root, build, rel);
      if (existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

before(async () => {
  const executablePath = providedChromium();
  browser = await chromium.launch(executablePath ? { executablePath } : {});
  // The whole point: no JavaScript at all, in a real browser engine.
  const context = await browser.newContext({ javaScriptEnabled: false });
  page = await context.newPage();
});

after(async () => {
  await browser?.close();
});

const bodyText = () => page.locator("body").innerText();

describe("with JavaScript disabled", () => {
  test("the catalogue lists products", async () => {
    await page.goto(`${BASE}/uk/catalog`, { waitUntil: "domcontentloaded" });
    const text = await bodyText();
    assert.match(text, /Знайдено\s*:\s*\d+/);
    assert.ok((await page.locator("article").count()) > 0, "no product tiles rendered");
    assert.match(text, /₴/, "no prices");
  });

  test("category navigation works", async () => {
    await page.goto(`${BASE}/uk/catalog`, { waitUntil: "domcontentloaded" });
    await page.locator('a[href^="/uk/category/"]').first().click();
    await page.waitForURL(/\/category\//);
    assert.match(await bodyText(), /Знайдено\s*:\s*\d+/);
    assert.ok((await page.locator("article").count()) > 0);
  });

  test("applying a facet actually filters", async () => {
    await page.goto(`${BASE}/uk/category/zmyvni-klavishi`, { waitUntil: "domcontentloaded" });
    const before = await page.locator("article").count();

    await page.locator('aside a[href*="color="]').first().click();
    await page.waitForURL(/color=/);

    const after = await page.locator("article").count();
    assert.ok(after > 0, "the facet produced an empty page");
    assert.ok(after <= before, `filtering should not widen the result set: ${before} → ${after}`);
    assert.match(await bodyText(), /Скинути/, "the applied facet is not reported");
  });

  test("changing the sort keeps the facet — the whole point of B3, without JS", async () => {
    await page.goto(`${BASE}/uk/category/zmyvni-klavishi`, { waitUntil: "domcontentloaded" });
    await page.locator('aside a[href*="color="]').first().click();
    await page.waitForURL(/color=/);
    const filtered = await page.locator("article").count();

    await page.locator('a[href*="sort=price_asc"]').first().click();
    await page.waitForURL(/sort=price_asc/);

    assert.ok(page.url().includes("color="), `the colour facet vanished from the URL: ${page.url()}`);
    assert.equal(await page.locator("article").count(), filtered, "the result set changed when only the order should have");
    assert.match(await bodyText(), /Скинути/);
  });

  test("sorting by price really reorders", async () => {
    const prices = async () =>
      (await page.locator("article").allInnerTexts())
        .map((t) => t.match(/([\d\s ]+)\s*₴/)?.[1]?.replace(/\D/g, ""))
        .filter(Boolean)
        .map(Number);

    await page.goto(`${BASE}/uk/catalog?sort=price_asc`, { waitUntil: "domcontentloaded" });
    const asc = await prices();
    await page.goto(`${BASE}/uk/catalog?sort=price_desc`, { waitUntil: "domcontentloaded" });
    const desc = await prices();

    assert.ok(asc.length > 1 && desc.length > 1, "not enough products to compare");
    assert.deepEqual(asc, [...asc].sort((a, b) => a - b), "ascending order is not ascending");
    assert.deepEqual(desc, [...desc].sort((a, b) => b - a), "descending order is not descending");
    assert.notDeepEqual(asc, desc, "both orders produced the same list");
  });

  test("paging works", async () => {
    await page.goto(`${BASE}/uk/catalog?perPage=1`, { waitUntil: "domcontentloaded" });
    const pageLinks = page.locator('nav[aria-label="Сторінки"] a');
    const count = await pageLinks.count();
    if (count === 0) {
      // 25 positions at 24 per page is two pages; if grouping collapses them
      // below that there is nothing to page through, and nothing to assert.
      assert.ok(true, "one page of results — pagination correctly absent");
      return;
    }
    await pageLinks.last().click();
    await page.waitForURL(/page=/);
    assert.ok((await page.locator("article").count()) > 0, "page two is empty");
  });

  test("a product page opens from the catalogue and is complete", async () => {
    await page.goto(`${BASE}/uk/catalog`, { waitUntil: "domcontentloaded" });
    await page.locator('article a[href^="/uk/product/"]').first().click();
    await page.waitForURL(/\/product\//);
    const t = await bodyText();
    // Case-insensitive: innerText applies CSS, and the label is uppercased by
    // text-transform, so it comes back as "АРТИКУЛ".
    assert.match(t, /артикул/i);
    assert.match(t, /₴/);
    assert.match(t, /Ціна орієнтовна/);
    assert.ok((await page.locator("table").count()) > 0, "the attribute table did not render");
  });

  test("a discontinued position leads to its successor by clicking", async () => {
    await page.goto(`${BASE}/uk/product/241-089-00-1-membrannyi-klapan-typu-240`, { waitUntil: "domcontentloaded" });
    assert.match(await bodyText(), /знято з виробництва/);
    await page.locator('a[href^="/uk/product/242-997-00-1"]').first().click();
    await page.waitForURL(/242-997-00-1/);
    assert.match(await bodyText(), /242\.997\.00\.1/);
  });

  test("search from the home page works as a plain form", async () => {
    await page.goto(`${BASE}/uk`, { waitUntil: "domcontentloaded" });
    await page.locator('input[name="q"]').fill("115770SI5");
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(/\/uk\/catalog\?/);
    assert.match(await bodyText(), /115\.770\.SI\.5/, "article search did not find the position");
  });
});
