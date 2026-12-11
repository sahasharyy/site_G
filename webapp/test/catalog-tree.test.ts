import { test } from "node:test";
import assert from "node:assert/strict";
import { rollUp, type CategoryNode } from "../src/lib/catalog-tree";

const node = (slug: string, goods: number, spare: number, children: CategoryNode[] = []): CategoryNode => ({
  id: slug, slug, path: slug, nameUk: slug, level: 1, children, goods, spare, count: 0, spareOnly: false,
});

test("a category of spare parts counts its parts, and its page lists them", () => {
  const parts = node("parts", 0, 0, [node("valves", 0, 3), node("seals", 0, 1)]);
  rollUp(parts);
  assert.equal(parts.count, 4);
  assert.equal(parts.spareOnly, true);
  assert.equal(parts.children[0].count, 3);
});

test("a mixed category counts only the goods its page lists by default", () => {
  const mixed = node("frames", 3, 2);
  rollUp(mixed);
  assert.equal(mixed.count, 3, "spare parts counted into a goods listing");
  assert.equal(mixed.spareOnly, false);
});

test("a parent over one goods child and one parts child is a goods category", () => {
  const root = node("root", 0, 0, [node("goods", 5, 0), node("parts", 0, 4)]);
  rollUp(root);
  assert.equal(root.goods, 5);
  assert.equal(root.spare, 4);
  assert.equal(root.count, 5);
  assert.equal(root.spareOnly, false);
  assert.equal(root.children[1].spareOnly, true);
  assert.equal(root.children[1].count, 4);
});

test("an empty category counts nothing and is not a parts category", () => {
  const empty = node("empty", 0, 0);
  rollUp(empty);
  assert.equal(empty.count, 0);
  assert.equal(empty.spareOnly, false);
});
