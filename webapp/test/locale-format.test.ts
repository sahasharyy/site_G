import { test } from "node:test";
import assert from "node:assert/strict";
import { countPositions, unitLabel, fillTemplate, dictionary } from "../src/lib/locale";

test("positions are counted in each language's plural forms (QA: «2 позицій»)", () => {
  assert.equal(countPositions(1, "uk"), "1 позиція");
  assert.equal(countPositions(2, "uk"), "2 позиції");
  assert.equal(countPositions(5, "uk"), "5 позицій");
  assert.equal(countPositions(11, "uk"), "11 позицій");
  assert.equal(countPositions(21, "uk"), "21 позиція");
  assert.equal(countPositions(22, "ru"), "22 позиции");
  assert.equal(countPositions(25, "ru"), "25 позиций");
  assert.equal(countPositions(1, "en"), "1 position");
  assert.equal(countPositions(2, "en"), "2 positions");
});

test("units are written the English way on English pages, unchanged elsewhere", () => {
  assert.equal(unitLabel("мм", "en"), "mm");
  assert.equal(unitLabel("кг", "en"), "kg");
  assert.equal(unitLabel("шт", "en"), "pcs");
  assert.equal(unitLabel("мм", "uk"), "мм");
  assert.equal(unitLabel("мм", "ru"), "мм");
  assert.equal(unitLabel("unknown", "en"), "unknown");
});

test("the product description fallback speaks the page's language", () => {
  const en = fillTemplate(dictionary("en").metaProduct, { name: "Sigma20", article: "115.770.SI.5" });
  assert.equal(en, "Sigma20 — article 115.770.SI.5. Geberit sanitary systems.");
  assert.doesNotMatch(en, /[а-яіїє]/i);
});

test("every page kind has a description in every language", () => {
  for (const l of ["uk", "en", "ru"] as const) {
    const t = dictionary(l);
    for (const d of [t.metaHome, t.metaCatalogue, t.metaCategory, t.metaProduct]) assert.ok(d.length >= 40 && d.length <= 170, `${l}: ${d}`);
  }
});
