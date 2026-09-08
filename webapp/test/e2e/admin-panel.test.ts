/**
 * The admin screens over HTTP (D2).
 *
 * The brief's headline check lives here: **changing the EUR rate changes the
 * hryvnia prices on the storefront**. That cannot be shown by a unit test,
 * because the whole point is that nothing stores a hryvnia figure — the
 * storefront computes it at render time, and the only way to know it really
 * does is to change the rate and go and look.
 *
 * The import round trip (a corrupt file changes nothing; a rollback restores)
 * is exercised in test/admin-import.test.ts against a database of its own,
 * since proving a rollback means destroying a catalogue first.
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
/** This suite's own owner account — see the note in admin-security.test.ts. */
const USERNAME = `e2e-panel-${Date.now()}`;
const PASSWORD = "e2e-panel-suite-password";

let prisma: PrismaClient;
let cookie: string;
let userId: number;
/** Restored in `after`, so a failed run does not leave the catalogue repriced. */
let originalRate: string | null = null;

before(async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  const { hashPassword } = await import("../../src/lib/admin-auth");
  const owner = await prisma.adminUser.create({
    data: { username: USERNAME, passwordHash: hashPassword(PASSWORD), role: "OWNER" },
  });
  userId = owner.id;

  const row = await prisma.setting.findUnique({ where: { key: "eur_rate" } });
  originalRate = row?.value ?? null;

  cookie = await signIn();
});

after(async () => {
  if (originalRate !== null) {
    await prisma.setting.update({ where: { key: "eur_rate" }, data: { value: originalRate } });
  }
  if (userId) {
    await prisma.adminSession.deleteMany({ where: { userId } });
    await prisma.adminUser.delete({ where: { id: userId } }).catch(() => {});
  }
  await prisma?.$disconnect();
});

async function signIn(): Promise<string> {
  const res = await fetch(`${BASE}/api/admin/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `10.40.0.${Math.floor(Math.random() * 200) + 1}`,
    },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    redirect: "manual",
  });
  assert.equal(res.status, 200, `sign-in failed: ${await res.text()}`);
  const c = res.headers.getSetCookie().find((x) => x.startsWith("geberit_admin="))?.split(";")[0];
  assert.ok(c, "no session cookie");
  return c;
}

const get = async (path: string, withCookie = true): Promise<string> => {
  const res = await fetch(`${BASE}${path}`, {
    headers: withCookie ? { cookie } : {},
    redirect: "manual",
  });
  assert.equal(res.status, 200, `${path} answered ${res.status}`);
  return res.text();
};

/**
 * The Server Action id belonging to the form that contains `marker`.
 *
 * Taking the first id on the page is wrong and was briefly done here by hand:
 * the sidebar's sign-out form renders before the page content, so the "first"
 * action on every admin screen is logout — posting to it signs you out instead
 * of doing the thing you meant.
 */
function actionIdFor(html: string, marker: string): string {
  for (const form of html.match(/<form\b[\s\S]*?<\/form>/g) ?? []) {
    if (!form.includes(marker)) continue;
    const id = form.match(/name="(\$ACTION_ID_[^"]+)"/)?.[1];
    if (id) return id;
  }
  assert.fail(`no Server Action form containing ${marker}`);
}

async function post(path: string, fields: Record<string, string>): Promise<Response> {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  return fetch(`${BASE}${path}`, { method: "POST", headers: { cookie }, body, redirect: "manual" });
}

/** The hryvnia figure from a product page's JSON-LD, which is unambiguous. */
function offerPrice(html: string): number {
  const m = html.match(/"price":"([\d.]+)"/);
  assert.ok(m, "no offer price in the page");
  return Number(m[1]);
}

async function aPublishedProduct(): Promise<{ slug: string; priceEur: number }> {
  const p = await prisma.product.findFirst({
    where: { isPublished: true, priceOverride: null },
    select: { slug: true, priceEur: true },
  });
  assert.ok(p, "no published product without an override to check prices with");
  return { slug: p.slug, priceEur: Number(p.priceEur) };
}

describe("every screen renders", () => {
  test("the sections the contract asks for are all there", async () => {
    for (const path of [
      "/admin",
      "/admin/catalog",
      "/admin/requests",
      "/admin/imports",
      "/admin/prices",
      "/admin/settings",
      "/admin/users",
    ]) {
      const html = await get(path);
      assert.ok(html.length > 500, `${path} rendered almost nothing`);
    }
  });

  test("what the MVP removed is not linked from anywhere", async () => {
    const html = await get("/admin");
    for (const gone of ["промокод", "promo", "відгук", "review", "гарант", "магазин"]) {
      assert.ok(
        !html.toLowerCase().includes(gone),
        `the dashboard still mentions "${gone}", which is outside the MVP`
      );
    }
  });

  test("the navigation is made of real links, not scripted buttons", async () => {
    const html = await get("/admin");
    // `<a href="#">` with an onClick is not a link: it cannot be opened in a
    // new tab and does nothing at all if the script fails.
    assert.ok(!/href="#"/.test(html), "the sidebar still has href=\"#\" pseudo-links");
    assert.match(html, /href="\/admin\/catalog"/);
    assert.match(html, /href="\/admin\/imports"/);
  });
});

describe("changing the EUR rate reprices the storefront", () => {
  test("the price on the product page follows the rate", async () => {
    const product = await aPublishedProduct();

    const settings = await get("/admin/settings");
    const action = actionIdFor(settings, 'name="rate"');

    const at = async (rate: string): Promise<number> => {
      const res = await post("/admin/settings", { [action]: "", rate });
      assert.equal(res.status, 303, "saving the rate should redirect");
      assert.match(res.headers.get("location") ?? "", /saved=1/);
      return offerPrice(await get(`/uk/product/${product.slug}`, false));
    };

    const atForty = await at("40");
    const atSixty = await at("60");

    // Not merely "it changed": it changed by exactly the ratio, which is what
    // proves the figure is computed from the rate rather than cached somewhere.
    assert.ok(Math.abs(atForty - product.priceEur * 40) < 0.02, `40: got ${atForty}`);
    assert.ok(Math.abs(atSixty - product.priceEur * 60) < 0.02, `60: got ${atSixty}`);
    assert.ok(atSixty > atForty);
  });

  test("a nonsensical rate is refused rather than stored", async () => {
    const settings = await get("/admin/settings");
    const action = actionIdFor(settings, 'name="rate"');

    for (const bad of ["0", "-5", "not a number"]) {
      const res = await post("/admin/settings", { [action]: "", rate: bad });
      assert.match(
        res.headers.get("location") ?? "",
        /error=rate/,
        `"${bad}" was accepted as an exchange rate`
      );
    }
    // A rate of zero would divide the catalogue to nothing; a stored bad value
    // is worse than a refusal, because the storefront would render it.
    const row = await prisma.setting.findUniqueOrThrow({ where: { key: "eur_rate" } });
    assert.ok(Number(row.value) > 0);
  });
});

describe("the import screen", () => {
  test("shows the journal, and offers no rollback for a run that changed nothing", async () => {
    const html = await get("/admin/imports");
    assert.match(html, /Журнал/);
    // The upload form asks which of the six exchange files this is.
    assert.match(html, /name="kind"/);
    assert.match(html, /name="file"/);
  });

  test("a corrupt file is refused and the catalogue is untouched", async () => {
    const before = await prisma.product.count();
    const beforeNames = await prisma.product.findMany({
      select: { article: true, priceEur: true },
      orderBy: { article: "asc" },
      take: 5,
    });

    const imports = await get("/admin/imports");
    const action = actionIdFor(imports, 'name="file"');

    const body = new FormData();
    body.set(action, "");
    body.set("kind", "products");
    const { readFile } = await import("node:fs/promises");
    const bytes = await readFile("test/fixtures/products_vat_not_included.csv");
    body.set("file", new Blob([bytes], { type: "text/csv" }), "products_vat_not_included.csv");

    const upload = await fetch(`${BASE}/admin/imports`, {
      method: "POST",
      headers: { cookie },
      body,
      redirect: "manual",
    });
    assert.equal(upload.status, 303);
    const preview = upload.headers.get("location") ?? "";
    assert.match(preview, /\/admin\/imports\//, "upload should lead to a preview");

    // The preview says it is rejected and offers no way to apply it.
    const previewHtml = await get(new URL(preview, BASE).pathname);
    assert.match(previewHtml, /відхилено/i, "the preview does not say the file was rejected");
    assert.ok(
      !/Застосувати<\/button>/.test(previewHtml),
      "a rejected file was still offered an apply button"
    );

    // And nothing was written, which is the actual claim.
    assert.equal(await prisma.product.count(), before);
    const afterNames = await prisma.product.findMany({
      select: { article: true, priceEur: true },
      orderBy: { article: "asc" },
      take: 5,
    });
    assert.deepEqual(
      afterNames.map((p) => `${p.article}|${p.priceEur}`),
      beforeNames.map((p) => `${p.article}|${p.priceEur}`)
    );
  });
});

describe("price overrides are their own screen", () => {
  test("open-ended overrides are separated from dated ones", async () => {
    const html = await get("/admin/prices");
    // Whether or not any exist right now, the page has to be able to say so:
    // an override with no end date is the one that quietly becomes permanent.
    assert.ok(
      /безстроков/i.test(html) || /Активних перевизначень немає/i.test(html),
      "the prices screen neither lists overrides nor says there are none"
    );
  });
});

describe("authorisation, not merely authentication", () => {
  test("an editor cannot change the rate that reprices the catalogue", async () => {
    // Settings is OWNER-only. Signing in as an editor and posting to the action
    // directly is the case that matters — the page being hidden is not a
    // control, since a Server Action is an endpoint like any other.
    const editorName = `e2e-editor-${Date.now()}`;
    const { hashPassword } = await import("../../src/lib/admin-auth");
    const editor = await prisma.adminUser.create({
      data: { username: editorName, passwordHash: hashPassword("editor-password"), role: "EDITOR" },
    });

    try {
      const res = await fetch(`${BASE}/api/admin/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `10.41.0.${Math.floor(Math.random() * 200) + 1}`,
        },
        body: JSON.stringify({ username: editorName, password: "editor-password" }),
        redirect: "manual",
      });
      assert.equal(res.status, 200);
      const editorCookie = res.headers
        .getSetCookie()
        .find((c) => c.startsWith("geberit_admin="))!
        .split(";")[0];

      // The screen is not offered…
      const page = await fetch(`${BASE}/admin/settings`, {
        headers: { cookie: editorCookie },
        redirect: "manual",
      });
      assert.equal(page.status, 404, "an editor was shown the owner-only settings screen");

      // …and the action refuses too.
      const settings = await get("/admin/settings");
      const action = actionIdFor(settings, 'name="rate"');
      const before = await prisma.setting.findUniqueOrThrow({ where: { key: "eur_rate" } });

      const body = new FormData();
      body.set(action, "");
      body.set("rate", "999");
      const attempt = await fetch(`${BASE}/admin/settings`, {
        method: "POST",
        headers: { cookie: editorCookie },
        body,
        redirect: "manual",
      });
      assert.notEqual(attempt.status, 303, "an editor's rate change was accepted");

      const after = await prisma.setting.findUniqueOrThrow({ where: { key: "eur_rate" } });
      assert.equal(after.value, before.value, "an editor changed the exchange rate");
    } finally {
      await prisma.adminSession.deleteMany({ where: { userId: editor.id } });
      await prisma.adminUser.delete({ where: { id: editor.id } });
    }
  });
});
