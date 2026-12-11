/**
 * /llms.txt — the site described for AI agents (llmstxt.org).
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

describe("/llms.txt", () => {
  test("is served as text, says who sells and on what terms", async () => {
    const res = await fetch(`${BASE}/llms.txt`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/plain; charset=utf-8/);
    const text = await res.text();
    assert.match(text, /^# .*ТОВ «Саніка Комплекс»/);
    assert.match(text, /^> /m, "no summary blockquote, as the convention asks");
    assert.match(text, /заявк/);
    assert.match(text, /безготівковий рахунок/);
    assert.match(text, /ПДВ 20 %/);
  });

  test("never claims to be the manufacturer's or its official store", async () => {
    const text = await (await fetch(`${BASE}/llms.txt`)).text();
    assert.match(text, /не є сайтом виробника Geberit чи його офіційного\s+представництва/);
    assert.match(text, /Not the manufacturer's\s+(?:>\s+)?website and not its official representative/);
    assert.doesNotMatch(text, /офіційний (онлайн-)?магазин|official (online )?store/i);
  });

  test("its links are absolute and lead to pages that exist", async () => {
    const text = await (await fetch(`${BASE}/llms.txt`)).text();
    const links = [...text.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map((m) => m[1]);
    assert.ok(links.length >= 8, `only ${links.length} links`);
    const categories = links.filter((l) => l.includes("/uk/category/"));
    assert.ok(categories.length > 0, "no category is listed");
    for (const link of [...categories.slice(0, 5), ...links.filter((l) => /collection=|sitemap|robots|\/(uk|en|ru)$/.test(l)).slice(0, 6)]) {
      const path = new URL(link).pathname + new URL(link).search;
      const r = await fetch(`${BASE}${path}`, { redirect: "manual" });
      assert.equal(r.status, 200, `${path} answered ${r.status}`);
    }
  });

  test("counts what is published", async () => {
    const text = await (await fetch(`${BASE}/llms.txt`)).text();
    const total = Number(text.match(/Увесь каталог\]\([^)]+\): (\d+)/)?.[1]);
    assert.ok(total > 0, "the catalogue total is missing");
  });
});
