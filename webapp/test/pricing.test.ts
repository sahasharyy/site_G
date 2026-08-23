/**
 * Price resolution (contract §4, §8a).
 *
 * Pure arithmetic, no database: the chain from a stored euro price to a
 * displayed hryvnia one is the part that has to be provably right, and it does
 * not need a catalogue to prove it.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { resolvePrice, isOverrideActive, VAT_RATE } from "../src/lib/pricing";

const RATE = "45.50";
const CATALOGUE = "142.00";
const NOW = new Date("2026-08-14T12:00:00Z");

describe("no override", () => {
  test("the catalogue price converts at the global rate", () => {
    const p = resolvePrice({ priceEur: CATALOGUE, globalRate: RATE, now: NOW });
    assert.equal(p.eur, "142.00");
    assert.equal(p.uah, "6461.00"); // 142.00 × 45.50
    assert.equal(p.priceSource, "catalogue");
    assert.equal(p.rateSource, "global");
    assert.equal(p.rate, "45.5");
    assert.equal(p.overrideExpired, false);
  });

  test("a null override is the same as none", () => {
    const p = resolvePrice({ priceEur: CATALOGUE, override: null, globalRate: RATE, now: NOW });
    assert.equal(p.priceSource, "catalogue");
    assert.equal(p.overrideExpired, false);
  });
});

describe("an active override", () => {
  test("outranks the catalogue price", () => {
    const p = resolvePrice({
      priceEur: CATALOGUE,
      override: { priceEur: "128.00", validUntil: new Date("2026-09-30"), rateOverride: null },
      globalRate: RATE,
      now: NOW,
    });
    assert.equal(p.eur, "128.00");
    assert.equal(p.uah, "5824.00"); // 128.00 × 45.50
    assert.equal(p.priceSource, "override");
    assert.equal(p.rateSource, "global", "an override without its own rate uses the global one");
    assert.equal(p.overrideExpired, false);
  });

  test("an open-ended override never lapses", () => {
    const override = { priceEur: "295.00", validUntil: null, rateOverride: null };
    assert.equal(isOverrideActive(override, new Date("2099-01-01")), true);
    const p = resolvePrice({ priceEur: CATALOGUE, override, globalRate: RATE, now: new Date("2099-01-01") });
    assert.equal(p.priceSource, "override");
  });

  test("it applies through the whole of its last day, not up to it", () => {
    // "акційна ціна до кінця вересня" with valid_until 2026-09-30 means the
    // 30th is still a promotional day.
    const override = { priceEur: "128.00", validUntil: new Date("2026-09-30"), rateOverride: null };
    assert.equal(isOverrideActive(override, new Date("2026-09-30T23:59:00Z")), true);
    assert.equal(isOverrideActive(override, new Date("2026-10-01T00:00:00Z")), false);
  });
});

describe("an expired override", () => {
  test("falls back to the catalogue price and says so", () => {
    const p = resolvePrice({
      priceEur: CATALOGUE,
      override: { priceEur: "128.00", validUntil: new Date("2026-07-31"), rateOverride: null },
      globalRate: RATE,
      now: NOW,
    });
    assert.equal(p.eur, "142.00");
    assert.equal(p.uah, "6461.00");
    assert.equal(p.priceSource, "catalogue");
    assert.equal(
      p.overrideExpired,
      true,
      "a lapsed override must be distinguishable from never having had one"
    );
  });

  test("an expired override's rate is not used either", () => {
    const p = resolvePrice({
      priceEur: CATALOGUE,
      override: { priceEur: "128.00", validUntil: new Date("2026-07-31"), rateOverride: "40.00" },
      globalRate: RATE,
      now: NOW,
    });
    assert.equal(p.rate, "45.5");
    assert.equal(p.rateSource, "global");
    assert.equal(p.uah, "6461.00");
  });
});

describe("rateOverride", () => {
  test("a per-position rate replaces the global one", () => {
    const p = resolvePrice({
      priceEur: CATALOGUE,
      override: { priceEur: "175.00", validUntil: new Date("2026-12-31"), rateOverride: "44.50" },
      globalRate: RATE,
      now: NOW,
    });
    assert.equal(p.eur, "175.00");
    assert.equal(p.uah, "7787.50"); // 175.00 × 44.50, not × 45.50
    assert.equal(p.rate, "44.5");
    assert.equal(p.rateSource, "override");
  });
});

describe("VAT is inside the price, never added to it", () => {
  test("the hryvnia figure is the euro figure times the rate, full stop", () => {
    const p = resolvePrice({ priceEur: "100.00", globalRate: "50", now: NOW });
    assert.equal(p.uah, "5000.00");
    assert.notEqual(p.uah, "6000.00", "20 % was added on top — it is already included");
    assert.equal(p.vatIncluded, true);
  });

  test("the VAT breakdown is the portion contained, not a surcharge", () => {
    // 120.00 gross at 20 % contains 20.00 of VAT: gross × 20/120.
    const p = resolvePrice({ priceEur: "120.00", globalRate: RATE, now: NOW });
    assert.equal(p.vatEur, "20.00");
    assert.equal(Number(p.eur), 120.0, "the breakdown must not change the price");
  });

  test("the rate is fixed at 20 % across the catalogue", () => {
    assert.equal(VAT_RATE.toString(), "0.2");
  });
});

describe("arithmetic that floating point gets wrong", () => {
  test("prices stay exact to the kopeck", () => {
    // 0.1 + 0.2 territory: in binary floats 34.20 × 3 is 102.60000000000001.
    const p = resolvePrice({ priceEur: "34.20", globalRate: "3", now: NOW });
    assert.equal(p.uah, "102.60");
  });

  test("a zero or negative rate is refused rather than producing free goods", () => {
    assert.throws(() => resolvePrice({ priceEur: CATALOGUE, globalRate: "0", now: NOW }), /greater than zero/);
    assert.throws(() => resolvePrice({ priceEur: CATALOGUE, globalRate: "-5", now: NOW }), /greater than zero/);
  });
});
