/**
 * Advertising platforms in a real browser. Every request to Google and Meta is
 * recorded and blocked, so nothing leaves the machine; what the page queued
 * for them (dataLayer, fbq.queue) is what is checked.
 *
 * The server must run with GA4_ID, GOOGLE_ADS_ID, GOOGLE_ADS_LEAD_LABEL,
 * META_PIXEL_ID and PRODUCT_FEEDS=on (CI sets made-up ones).
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { providedChromium } from "../helpers/chromium";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const THIRD_PARTY = /googletagmanager|google-analytics|googleadservices|doubleclick|facebook/;

let browser: Browser;
before(async () => {
  const executablePath = providedChromium();
  browser = await chromium.launch(executablePath ? { executablePath } : {});
  const html = await (await fetch(`${BASE}/uk`)).text();
  assert.match(html, /id="mkt-config"/, "start the server with the advertising IDs set — see the top of this file");
});
after(async () => {
  await browser?.close();
});

async function visitor(): Promise<{ context: BrowserContext; page: Page; requests: string[] }> {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": `10.70.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` } });
  const requests: string[] = [];
  await context.route((url) => !url.href.startsWith(BASE), (route) => {
    if (THIRD_PARTY.test(route.request().url())) requests.push(route.request().url());
    return route.abort();
  });
  return { context, page: await context.newPage(), requests };
}

/** Everything queued for Google and Meta on the current document. */
const queued = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { dataLayer?: ArrayLike<unknown>[]; fbq?: { queue: ArrayLike<unknown>[]; disablePushState: boolean } };
    return { google: (w.dataLayer ?? []).map((a) => Array.from(a)), meta: (w.fbq?.queue ?? []).map((a) => Array.from(a)) };
  });
type Call = unknown[];
const named = (calls: Call[], name: string) => calls.filter((c) => c[1] === name).map((c) => c[2] as Record<string, never> & { [k: string]: unknown });

const agree = async (page: Page) => {
  await page.click('[data-consent="granted"]');
  await page.waitForFunction(() => "fbq" in window);
};
async function firstProduct(): Promise<string> {
  const html = await (await fetch(`${BASE}/uk/catalog`)).text();
  return html.match(/\/uk\/product\/[a-z0-9-]+/)![0];
}

describe("before the visitor agrees", () => {
  test("nothing third-party is loaded and no marketing cookie is set, on any kind of page", async () => {
    const { context, page, requests } = await visitor();
    for (const path of ["/uk", "/uk/catalog", "/uk/catalog?q=sigma", await firstProduct()]) {
      await page.goto(BASE + path);
      await page.waitForSelector("#consent:not([hidden])");
    }
    assert.deepEqual(requests, []);
    assert.deepEqual((await context.cookies()).map((c) => c.name), []);
    await context.close();
  });

  test("refusing is remembered, keeps everything off, and leaves no event from the cart", async () => {
    const { context, page, requests } = await visitor();
    await page.goto(BASE + (await firstProduct()));
    await page.click('[data-consent="denied"]');
    await page.click('main form button[type="submit"]');
    await page.waitForURL(/\/uk\/cart/);
    assert.equal(await page.locator("#consent").isVisible(), false);
    assert.deepEqual(requests, []);
    assert.equal((await context.cookies()).some((c) => c.name === "mkt_event"), false);
    await context.close();
  });
});

describe("after the visitor agrees", () => {
  test("a product page reports the product, once, under its article", async () => {
    const { context, page, requests } = await visitor();
    const path = await firstProduct();
    await page.goto(BASE + path);
    const article = await page.locator('input[name="article"]').first().getAttribute("value");
    await agree(page);
    const q = await queued(page);

    assert.ok(requests.some((u) => u.includes("googletagmanager.com/gtag/js?id=G-")), "the Google tag was not loaded");
    assert.ok(requests.some((u) => u.includes("connect.facebook.net")), "the Meta pixel was not loaded");
    const consent = q.google.filter((c) => c[0] === "consent").map((c) => c[1]);
    assert.deepEqual(consent, ["default", "update"], "Google must hear about consent before anything else");
    assert.equal(q.google[0][0], "consent");

    const views = named(q.google, "view_item");
    assert.equal(views.length, 1);
    const item = (views[0].items as { id: string; item_id: string; google_business_vertical: string; price: number }[])[0];
    assert.equal(item.id, article);
    assert.equal(item.item_id, article);
    assert.equal(item.google_business_vertical, "retail");
    assert.ok(item.price > 0);
    assert.equal(views[0].currency, "UAH");

    assert.deepEqual(q.meta[0].slice(0, 3), ["set", "autoConfig", false], "automatic collection must be off before init");
    assert.equal(q.meta.filter((c) => c[1] === "PageView").length, 1);
    assert.deepEqual(named(q.meta, "ViewContent")[0].content_ids, [article]);
    await context.close();
  });

  test("following links reports each page as itself, without a reload", async () => {
    const { context, page } = await visitor();
    await page.goto(`${BASE}/uk/catalog`);
    await agree(page);
    await page.evaluate(() => { (window as unknown as { marker: number }).marker = 1; });
    await page.locator('main a[href^="/uk/product/"]').first().click();
    await page.waitForURL(/\/uk\/product\//);
    await page.waitForFunction(() => (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer.some((a) => a[1] === "view_item"));
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => (window as unknown as { marker?: number }).marker), 1, "the page was reloaded — this test then checks nothing");
    const article = await page.locator('input[name="article"]').first().getAttribute("value");
    const q = await queued(page);
    assert.equal(named(q.google, "view_item_list").length, 1);
    assert.deepEqual(named(q.google, "view_item").map((e) => (e.items as { id: string }[])[0].id), [article]);
    assert.equal(q.meta.filter((c) => c[1] === "PageView").length, 2);
    assert.equal(named(q.google, "page_view").length, 1, "Google Ads was not told of the second page");
    await context.close();
  });

  test("a new address with the old page still on screen does not report the old product again", async () => {
    const { context, page } = await visitor();
    await page.goto(BASE + (await firstProduct()));
    await agree(page);
    await page.evaluate(() => {
      history.pushState(null, "", "/uk/product/the-next-one");
      document.body.appendChild(document.createElement("div"));
    });
    await page.waitForFunction(() => (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer.some((a) => a[1] === "page_view"));
    assert.equal(named((await queued(page)).google, "view_item").length, 1);
    await context.close();
  });

  test("a search, the cart, the form and a sent request; nothing personal goes along", async () => {
    const { context, page } = await visitor();
    await page.goto(`${BASE}/uk/catalog?q=sigma`);
    await agree(page);
    assert.equal(named((await queued(page)).google, "view_search_results")[0].send_to, "AW-1234567890", "GA4 counts searches itself");
    assert.equal(named((await queued(page)).meta, "Search")[0].search_string, "sigma");

    await page.goto(BASE + (await firstProduct()));
    const article = await page.locator('input[name="article"]').first().getAttribute("value");
    await page.fill('main input[name="qty"]', "2");
    await page.click('main form button[type="submit"]');
    await page.waitForURL(/\/uk\/cart/);
    await page.waitForFunction(() => (window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer?.some((a) => a[1] === "add_to_cart"));
    let q = await queued(page);
    const added = named(q.google, "add_to_cart");
    assert.equal(added.length, 1);
    assert.deepEqual((added[0].items as { id: string; quantity: number }[]).map((i) => [i.id, i.quantity]), [[article, 2]]);
    assert.equal(named(q.meta, "AddToCart").length, 1);
    assert.equal((await context.cookies()).some((c) => c.name === "mkt_event"), false, "the event would be reported again");

    await page.goto(`${BASE}/uk/request`);
    await page.waitForFunction(() => (window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer?.some((a) => a[1] === "begin_checkout"));
    assert.equal(named((await queued(page)).meta, "InitiateCheckout")[0].num_items, 2);
    await page.fill('[name="name"]', "Тарас Рекламний");
    await page.fill('[name="phone"]', "+380671112233");
    await page.fill('[name="email"]', `ads-${Date.now()}@example.com`);
    await page.check('[name="ship"][value="PICKUP"]');
    await page.click('main form button[type="submit"]');
    await page.waitForURL(/\/request\/sent/);
    await page.waitForFunction(() => (window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer?.some((a) => a[1] === "conversion"));
    q = await queued(page);
    const no = new URL(page.url()).searchParams.get("no");
    const [conversion] = named(q.google, "conversion");
    assert.equal(conversion.send_to, "AW-1234567890/TestLeadLabel_1");
    assert.equal(conversion.transaction_id, no);
    assert.ok((conversion.value as unknown as number) > 0);
    const lead = q.meta.find((c) => c[1] === "Lead")!;
    assert.deepEqual(lead[3], { eventID: no });
    assert.doesNotMatch(JSON.stringify(q), /Тарас|671112233|ads-\d+@/, "personal data reached the platforms");

    // Reloading the confirmation is not a second request.
    await page.reload();
    await page.waitForFunction(() => "fbq" in window);
    await page.waitForTimeout(200);
    assert.equal(named((await queued(page)).google, "conversion").length, 0);
    await context.close();
  });

  test("consent can be taken back from the footer: cookies go, and nothing loads any more", async () => {
    const { context, page, requests } = await visitor();
    await page.goto(`${BASE}/en`);
    await agree(page);
    await page.evaluate(() => { document.cookie = "_ga=GA1.1.1; path=/"; document.cookie = "_fbp=fb.1.1; path=/"; });
    await page.click("[data-consent-open]");
    await Promise.all([page.waitForEvent("load"), page.click('[data-consent="denied"]')]);
    requests.length = 0;
    await page.goto(`${BASE}/en/catalog`);
    await page.waitForTimeout(200);
    assert.deepEqual(requests, []);
    assert.deepEqual((await context.cookies()).map((c) => `${c.name}=${c.value}`), ["cookie_consent=denied"]);
    await context.close();
  });
});

describe("where it must not be", () => {
  test("the admin panel carries none of it", async () => {
    const html = await (await fetch(`${BASE}/admin/login`)).text();
    assert.doesNotMatch(html, /mkt-config|marketing\.js|id="consent"/);
  });
});

describe("product feeds", () => {
  test("both platforms get a feed whose items lead to their product pages", async () => {
    for (const target of ["google", "meta"]) {
      const res = await fetch(`${BASE}/feeds/${target}-uk.xml`);
      assert.equal(res.status, 200, target);
      assert.match(res.headers.get("content-type") ?? "", /application\/xml/);
      const xml = await res.text();
      const [first] = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
      assert.ok(first, `${target}: no items`);
      const field = (name: string) => first.match(new RegExp(`<g:${name}>([^<]*)<`))?.[1] ?? "";
      const page = await (await fetch(BASE + new URL(field("link")).pathname)).text();
      assert.ok(page.includes(`"sku":"${field("id")}"`));
      // The figure itself is compared in test/marketing-feed.test.ts: here
      // another suite may be changing the exchange rate at this moment.
      assert.match(field("price"), /^\d+\.\d{2} UAH$/);
      assert.match(field("availability"), target === "google" ? /^(in_stock|out_of_stock|backorder)$/ : /^(in|out of) stock$/);
    }
  });

  test("an unknown feed is a 404, not a page", async () => {
    assert.equal((await fetch(`${BASE}/feeds/yahoo-uk.xml`)).status, 404);
  });
});
