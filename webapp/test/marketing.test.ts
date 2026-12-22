/**
 * Advertising platforms: what is switched on, what the feeds say, and that
 * nothing about them is on the page unless configured.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";

import { Marketing } from "../src/components/marketing";
import { feedsEnabled, marketingConfig, marketingConfigProblem } from "../src/lib/marketing/config";
import { cartItems, encodeActionEvent } from "../src/lib/marketing/events";
import { feedAvailability, renderFeed, xmlText, type FeedItem } from "../src/lib/marketing/feed";

const full = { GA4_ID: "G-ABC123XYZ", GOOGLE_ADS_ID: "AW-1234567890", GOOGLE_ADS_LEAD_LABEL: "AbC-D_efG-h12", META_PIXEL_ID: "123456789012345" };

describe("which platforms are on", () => {
  test("each from its own variable; none means nothing at all", () => {
    assert.deepEqual(marketingConfig(full), { ga4: "G-ABC123XYZ", ads: "AW-1234567890", adsLeadLabel: "AbC-D_efG-h12", meta: "123456789012345" });
    assert.equal(marketingConfig({}), null);
    assert.equal(marketingConfig({ GOOGLE_ADS_LEAD_LABEL: "AbC-D_efG-h12" }), null, "a label alone is no platform");
    assert.equal(marketingConfig({ META_PIXEL_ID: full.META_PIXEL_ID })?.ga4, null);
  });

  test("a value that is not an ID never reaches the page, and is named at startup", () => {
    for (const [name, bad] of [
      ["GA4_ID", "G-1');alert(1);//"], ["GA4_ID", "UA-12345-1"], ["GOOGLE_ADS_ID", "1234567890"],
      ["GOOGLE_ADS_ID", "AW-12</script>"], ["META_PIXEL_ID", "123');x("], ["META_PIXEL_ID", "abc"],
    ]) {
      assert.equal(marketingConfig({ [name]: bad }), null, bad);
      assert.match(marketingConfigProblem({ [name]: bad }) ?? "", new RegExp(name), bad);
    }
    assert.equal(marketingConfigProblem(full), null);
    assert.equal(marketingConfigProblem({}), null);
    assert.match(marketingConfigProblem({ GOOGLE_ADS_ID: full.GOOGLE_ADS_ID }) ?? "", /LEAD_LABEL/);
  });

  test("the feeds are off unless switched on", () => {
    assert.equal(feedsEnabled({}), false);
    assert.equal(feedsEnabled({ PRODUCT_FEEDS: "on" }), true);
  });
});

describe("the banner", () => {
  test("nothing without a platform; hidden, naming only the platforms in use, with no third-party script", () => {
    assert.equal(Marketing({ locale: "uk", config: null }), null);
    const html = renderToStaticMarkup(Marketing({ locale: "uk", config: marketingConfig({ META_PIXEL_ID: full.META_PIXEL_ID }) })!);
    assert.match(html, /<section id="consent"[^>]*hidden/);
    assert.match(html, /cookies Meta:/);
    assert.doesNotMatch(html, /Google|\{platforms\}|googletagmanager|facebook/);
  });
});

describe("events left by a Server Action", () => {
  test("fifty lines fit in a cookie, and carry no names", () => {
    const lines = Array.from({ length: 50 }, (_, i) => ({ article: `115.770.SI.${100 + i}`, name: "Клавіша змиву", qty: 999, unitUah: "123456.78" }));
    const value = encodeActionEvent({ name: "generate_lead", items: cartItems(lines), value: 6166666.11, id: "ЗВ-261222-ABCD" });
    assert.ok(encodeURIComponent(value).length < 3900, `${encodeURIComponent(value).length} bytes`);
    assert.ok(!value.includes("Клавіша"));
  });
});

describe("product feeds", () => {
  const now = new Date("2026-12-22T10:00:00Z");
  const item: FeedItem = {
    article: "115.770.SI.5", title: 'Клавіша <Sigma20> & "хром"', description: "Опис\u0000", link: "https://shop.example/uk/product/x",
    images: ["https://cdn.example/1.webp", "https://cdn.example/2.webp?a=1&b=2"], uah: "6390.00",
    availability: { kind: "in_stock", qty: 3 }, categoryPath: "Змивні клавіші/Sigma", collection: "Sigma", isSparePart: false,
  };
  const opts = { title: "T", link: "https://shop.example/uk", now };

  test("Google and Meta are each told in their own words", () => {
    assert.deepEqual(feedAvailability({ kind: "in_stock", qty: 1 }, "google", now), { value: "in_stock" });
    assert.deepEqual(feedAvailability({ kind: "in_stock", qty: 1 }, "meta", now), { value: "in stock" });
    const coming = { kind: "in_transit", qty: 5, eta: new Date("2027-01-15") } as const;
    assert.deepEqual(feedAvailability(coming, "google", now), { value: "backorder", date: "2027-01-15T00:00+0000" });
    assert.deepEqual(feedAvailability(coming, "meta", now), { value: "out of stock" });
  });

  test("a backorder without a date, or with a past one, is out of stock", () => {
    for (const eta of [null, new Date("2026-01-01")]) {
      assert.deepEqual(feedAvailability({ kind: "on_order", eta }, "google", now), { value: "out_of_stock" });
    }
  });

  test("an item carries the article as id and mpn, the hryvnia price and the category", () => {
    const xml = renderFeed([item], "google", opts);
    for (const part of [
      "<g:id>115.770.SI.5</g:id>", "<g:mpn>115.770.SI.5</g:mpn>", "<g:price>6390.00 UAH</g:price>", "<g:brand>Geberit</g:brand>",
      "<g:product_type>Змивні клавіші &gt; Sigma</g:product_type>", "<g:additional_image_link>https://cdn.example/2.webp?a=1&amp;b=2</g:additional_image_link>",
      "<g:title>Клавіша &lt;Sigma20&gt; &amp; &quot;хром&quot;</g:title>", "<g:description>Опис</g:description>",
    ]) assert.ok(xml.includes(part), part);
  });

  test("text cannot break the XML", () => {
    assert.equal(xmlText("a\u0000\u000b\ud800b\n</item>"), "ab\n&lt;/item&gt;");
  });
});
