import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "../src/generated/prisma/client";
import { parseRate, rateChangeNeedsConfirmation, RATE_CONFIRM_THRESHOLD } from "../src/lib/settings";

const d = (v: string) => new Prisma.Decimal(v);

test("parseRate takes a comma or a dot, and nothing that is not a positive number", () => {
  assert.equal(parseRate("45,50")?.toString(), "45.5");
  assert.equal(parseRate(" 45.5 ")?.toString(), "45.5");
  for (const bad of ["", "0", "-1", "abc", "4 5", "1e3", "45.5.1", "Infinity", "0x2d"]) {
    assert.equal(parseRate(bad), null, bad);
  }
});

test("a change above the threshold needs confirmation, either way", () => {
  assert.equal(RATE_CONFIRM_THRESHOLD, 0.1);
  assert.equal(rateChangeNeedsConfirmation(d("45"), d("4550")), true, "×100 typo");
  assert.equal(rateChangeNeedsConfirmation(d("45"), d("4.55")), true, "÷10 typo");
  assert.equal(rateChangeNeedsConfirmation(d("45"), d("50")), true, "+11%");
  assert.equal(rateChangeNeedsConfirmation(d("45"), d("40")), true, "-11%");
});

test("an ordinary move, or the very first rate, does not", () => {
  assert.equal(rateChangeNeedsConfirmation(d("45"), d("46.2")), false);
  assert.equal(rateChangeNeedsConfirmation(d("45"), d("49.5")), false, "exactly 10% is allowed");
  assert.equal(rateChangeNeedsConfirmation(d("45"), d("45")), false);
  assert.equal(rateChangeNeedsConfirmation(null, d("45")), false);
});
