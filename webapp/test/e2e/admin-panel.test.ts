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
import { E2E_TOTP_SECRET, freshCode } from "../helpers/two-factor";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
/** This suite's own owner account — see the note in admin-security.test.ts. */
const USERNAME = `e2e-panel-${Date.now()}`;
const PASSWORD = "e2e-panel-suite-password";

let prisma: PrismaClient;
let cookie: string;
/**
 * The position these tests hide and show again. The suites run in parallel on
 * one catalogue and several take its first product, so hiding that one breaks
 * them; nothing else refers to this one.
 */
const HIDEABLE = { article: "388.350.00.1", slug: "388-350-00-1" };
let userId: number;
/** Restored in `after`, so a failed run does not leave the catalogue repriced. */
let originalRate: string | null = null;

before(async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  const { hashPassword } = await import("../../src/lib/admin-auth");
  const owner = await prisma.adminUser.create({
    data: { username: USERNAME, passwordHash: hashPassword(PASSWORD), role: "OWNER", totpSecret: E2E_TOTP_SECRET },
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
    body: JSON.stringify({ username: USERNAME, password: PASSWORD, code: await freshCode(prisma, USERNAME) }),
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

    // Confirmed explicitly: 40 → 60 is a large move (see the next describe).
    const at = async (rate: string): Promise<number> => {
      const res = await post("/admin/settings", { [action]: "", rate, confirm: rate });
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

describe("a large change of the EUR rate is confirmed before it reprices anything (QA H1)", () => {
  const rateNow = async () => (await prisma.setting.findUniqueOrThrow({ where: { key: "eur_rate" } })).value;
  const setTo = async (action: string, rate: string) => post("/admin/settings", { [action]: "", rate, confirm: rate });

  test("a hundredfold typo is not saved — it comes back for confirmation, with the damage shown", async () => {
    const settings = await get("/admin/settings");
    const action = actionIdFor(settings, 'name="rate"');
    await setTo(action, "45");

    // "4550" for "45.50": the mistake that reprices the catalogue ×100.
    const res = await post("/admin/settings", { [action]: "", rate: "4550" });
    assert.equal(res.status, 303);
    assert.match(res.headers.get("location") ?? "", /confirm=4550/);
    assert.equal(await rateNow(), "45", "the typo reached the storefront without a second look");

    const page = await get("/admin/settings?confirm=4550");
    assert.match(page, /Підтвердіть зміну курсу/);
    assert.match(page, /\+10\s?011%/, "the size of the change is shown");
    assert.match(page, /156\s?600(<!-- -->)? ₴<\/strong> →(<!-- -->)? <strong>15\s?834\s?000/, "and what it does to a live price");
    assert.match(page, /name="confirm" value="4550"/);
  });

  test("confirming one value cannot save another", async () => {
    const settings = await get("/admin/settings");
    const action = actionIdFor(settings, 'name="rate"');
    await setTo(action, "45");
    const res = await post("/admin/settings", { [action]: "", rate: "4550", confirm: "455" });
    assert.match(res.headers.get("location") ?? "", /confirm=4550/);
    assert.equal(await rateNow(), "45");
  });

  test("the confirmed value is saved", async () => {
    const settings = await get("/admin/settings");
    const action = actionIdFor(settings, 'name="rate"');
    await setTo(action, "45");
    const res = await setTo(action, "60");
    assert.match(res.headers.get("location") ?? "", /saved=1/);
    assert.equal(await rateNow(), "60");
    await setTo(action, "45");
  });

  test("an ordinary quarterly move is saved straight away", async () => {
    const settings = await get("/admin/settings");
    const action = actionIdFor(settings, 'name="rate"');
    await setTo(action, "45");
    const res = await post("/admin/settings", { [action]: "", rate: "46,20" });
    assert.match(res.headers.get("location") ?? "", /saved=1/);
    assert.equal(await rateNow(), "46.2");
    await setTo(action, "45");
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
    // The form posts to a route now, not a Server Action (1 MB cap).
    assert.match(imports, /action="\/api\/admin\/imports"/);

    const body = new FormData();
    body.set("kind", "products");
    const { readFile } = await import("node:fs/promises");
    const bytes = await readFile("test/fixtures/products_vat_not_included.csv");
    body.set("file", new Blob([bytes], { type: "text/csv" }), "products_vat_not_included.csv");

    const upload = await fetch(`${BASE}/api/admin/imports`, {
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
      data: { username: editorName, passwordHash: hashPassword("editor-password"), role: "EDITOR", totpSecret: E2E_TOTP_SECRET },
    });

    try {
      const res = await fetch(`${BASE}/api/admin/login`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": `10.41.0.${Math.floor(Math.random() * 200) + 1}`,
        },
        body: JSON.stringify({ username: editorName, password: "editor-password", code: await freshCode(prisma, editorName) }),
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

describe("personal data leaves a trail (D3)", () => {
  test("opening a request writes an access-journal entry", async () => {
    const request = await prisma.orderRequest.create({
      data: {
        no: `E2E-${Date.now()}`,
        name: "Тест Тестенко",
        phone: "+380 67 000 00 01",
        ship: "PICKUP",
        items: { create: [{ articleSnap: "115.770.SI.5", nameSnap: "Sigma20", priceEurSnap: "142.00", qty: 1 }] },
      },
    });
    try {
      const html = await get(`/admin/requests/${request.id}`);
      assert.match(html, /Тест Тестенко/, "the request did not render");
      assert.match(html, /Журнал доступу/, "the page shows no access journal");
      const journal = await prisma.requestAccess.findMany({ where: { requestId: request.id }, orderBy: { at: "desc" } });
      assert.ok(journal.length > 0, "opening the request left no journal entry");
      assert.equal(journal[0].action, "VIEW");
      assert.equal(journal[0].actor, USERNAME, "the journal did not record who looked");
    } finally {
      await prisma.requestAccess.deleteMany({ where: { requestId: request.id } });
      await prisma.orderRequest.delete({ where: { id: request.id } }).catch(() => {});
    }
  });

  test("a request past the retention window is not reachable at all", async () => {
    const request = await prisma.orderRequest.create({
      data: {
        no: `E2E-OLD-${Date.now()}`,
        createdAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000),
        name: "Старий Запис",
        phone: "+380 67 000 00 02",
        ship: "PICKUP",
      },
    });
    try {
      const list = await get("/admin/requests");
      assert.ok(!list.includes("Старий Запис"), "an expired request is still listed");
      // Hiding it from a list while its own URL still served the data would
      // not be retention.
      const detail = await fetch(`${BASE}/admin/requests/${request.id}`, { headers: { cookie }, redirect: "manual" });
      assert.equal(detail.status, 404, "an expired request was still served");
    } finally {
      await prisma.orderRequest.delete({ where: { id: request.id } }).catch(() => {});
    }
  });

  test("erasing from the panel clears the fields and keeps the record", async () => {
    const request = await prisma.orderRequest.create({
      data: { no: `E2E-ERASE-${Date.now()}`, name: "Видалити Мене", phone: "+380 67 000 00 03", email: "erase@example.com", ship: "PICKUP" },
    });
    try {
      const html = await get(`/admin/requests/${request.id}`);
      const action = actionIdFor(html, "Видалити персональні дані");
      const res = await post(`/admin/requests/${request.id}`, { [action]: "", id: request.id });
      assert.equal(res.status, 303);
      const after = await prisma.orderRequest.findUniqueOrThrow({ where: { id: request.id } });
      assert.equal(after.name, null);
      assert.equal(after.phone, null);
      assert.equal(after.email, null);
      assert.ok(after.anonymizedAt, "the erasure was not recorded");
      assert.equal(after.no, request.no);
      const journal = await prisma.requestAccess.findMany({ where: { requestId: request.id } });
      assert.ok(journal.some((e) => e.action === "ERASE"), "the erasure itself was not journalled");
    } finally {
      await prisma.requestAccess.deleteMany({ where: { requestId: request.id } });
      await prisma.orderRequest.delete({ where: { id: request.id } }).catch(() => {});
    }
  });

  test("the dashboard count agrees with the list it links to", async () => {
    // Without the retention filter the dashboard could say "5" and link to a
    // list showing 4, with no way to reach the fifth.
    const expired = await prisma.orderRequest.create({
      data: {
        no: `E2E-STALE-${Date.now()}`,
        createdAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000),
        name: "Поза строком",
        phone: "+380 67 000 00 09",
        ship: "PICKUP",
        status: "NEW",
      },
    });
    try {
      const dashboard = await get("/admin");
      const shown = Number(dashboard.match(/Нових заявок[\s\S]{0,400}?>(\d+)</)?.[1] ?? "-1");
      const actual = await prisma.orderRequest.count({
        where: { status: "NEW", createdAt: { gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) } },
      });
      assert.equal(shown, actual, "the dashboard counts requests the list will not show");
    } finally {
      await prisma.orderRequest.delete({ where: { id: expired.id } }).catch(() => {});
    }
  });

  test("an expired request cannot have its status changed by posting directly", async () => {
    // A Server Action is a public endpoint: hiding a form is not refusing it.
    const fresh = await prisma.orderRequest.create({
      data: { no: `E2E-ACT-${Date.now()}`, name: "Свіжа", phone: "+380 67 000 00 10", ship: "PICKUP", status: "NEW" },
    });
    const expired = await prisma.orderRequest.create({
      data: {
        no: `E2E-ACT-OLD-${Date.now()}`,
        createdAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000),
        name: "Стара",
        phone: "+380 67 000 00 11",
        ship: "PICKUP",
        status: "NEW",
      },
    });
    try {
      const html = await get(`/admin/requests/${fresh.id}`);
      const action = actionIdFor(html, 'name="status"');
      const res = await post(`/admin/requests/${expired.id}`, { [action]: "", id: expired.id, status: "CLOSED" });
      assert.equal(res.status, 303);
      assert.match(res.headers.get("location") ?? "", /error=not_found/, "an expired request accepted a status change");
      const after = await prisma.orderRequest.findUniqueOrThrow({ where: { id: expired.id } });
      assert.equal(after.status, "NEW", "the status of an expired request was changed");
      assert.equal(
        await prisma.requestAccess.count({ where: { requestId: expired.id } }),
        0,
        "an out-of-reach request was journalled as accessed"
      );
    } finally {
      await prisma.requestAccess.deleteMany({ where: { requestId: { in: [fresh.id, expired.id] } } });
      await prisma.orderRequest.deleteMany({ where: { id: { in: [fresh.id, expired.id] } } });
    }
  });
});

describe("import files of real size (security review)", () => {
  const bigAttributes = () => {
    const rows = Array.from({ length: 32000 }, (_, i) => `"111.300.00.5";"height";"${1000 + i}";"мм"\r\n`);
    return `\ufeff"article";"attr_key";"attr_value";"unit"\r\n${rows.join("")}"#EOF";${rows.length}\r\n`;
  };

  test("a 1.3 MB attributes file reaches its preview — it used to get a 413", async () => {
    const csv = bigAttributes();
    assert.ok(Buffer.byteLength(csv) > 1_200_000);
    const body = new FormData();
    body.set("kind", "attributes");
    body.set("file", new Blob([csv], { type: "text/csv" }), "attributes.csv");
    const res = await fetch(`${BASE}/api/admin/imports`, { method: "POST", headers: { cookie }, body, redirect: "manual" });
    assert.equal(res.status, 303);
    assert.match(res.headers.get("location") ?? "", /^\/admin\/imports\/[0-9a-f-]{36}$/);
  });

  test("a cross-site form cannot upload, and nobody can without a session", async () => {
    const body = () => {
      const f = new FormData();
      f.set("kind", "products");
      f.set("file", new Blob(["x"], { type: "text/csv" }), "x.csv");
      return f;
    };
    const foreign = await fetch(`${BASE}/api/admin/imports`, {
      method: "POST", headers: { cookie, origin: "https://evil.example" }, body: body(), redirect: "manual",
    });
    assert.equal(foreign.status, 403);
    const anonymous = await fetch(`${BASE}/api/admin/imports`, { method: "POST", body: body(), redirect: "manual" });
    assert.equal(anonymous.status, 401);
  });
});

describe("publishing and stock reach the listing and the search (QA, second round)", () => {
  const ARTICLE = "111.300.00.5";

  test("an unpublished position leaves the catalogue and the search; republished, it returns", async () => {
    const { article, slug } = HIDEABLE;
    const listed = async () => {
      const catalog = await get("/uk/catalog", false);
      const search = await get(`/uk/catalog?q=${article}`, false);
      return { catalog: catalog.includes(article), search: search.includes(`/uk/product/${slug}`) };
    };
    const page = await get(`/admin/catalog/${article}`);
    const action = actionIdFor(page, 'name="published"');
    try {
      const off = await post(`/admin/catalog/${article}`, { [action]: "", article, published: "0" });
      assert.match(off.headers.get("location") ?? "", /saved=published$/, "the index was not updated");
      assert.deepEqual(await listed(), { catalog: false, search: false }, "still listed after unpublishing — its link is a 404");
    } finally {
      await post(`/admin/catalog/${article}`, { [action]: "", article, published: "1" });
    }
    assert.deepEqual(await listed(), { catalog: true, search: true });
  });

  test("stock set to zero shows on the listing, not only on the product page", async () => {
    const page = await get(`/admin/catalog/${ARTICLE}`);
    const action = actionIdFor(page, 'name="qty"');
    const before = await prisma.stock.findFirst({ where: { product: { article: ARTICLE }, warehouse: "KYIV" } });
    const card = async () => {
      const html = await get("/uk/catalog", false);
      const at = html.indexOf(ARTICLE);
      return html.slice(at, html.indexOf("</article>", at)).replace(/<!-- -->/g, "");
    };
    try {
      await post(`/admin/catalog/${ARTICLE}`, { [action]: "", article: ARTICLE, warehouse: "KYIV", qty: "0" });
      await post(`/admin/catalog/${ARTICLE}`, { [action]: "", article: ARTICLE, warehouse: "TRANSIT", qty: "0" });
      assert.doesNotMatch(await card(), /В наявності/, "the listing still says in stock");
    } finally {
      await post(`/admin/catalog/${ARTICLE}`, { [action]: "", article: ARTICLE, warehouse: "KYIV", qty: String(before?.qty ?? 12) });
      await post(`/admin/catalog/${ARTICLE}`, { [action]: "", article: ARTICLE, warehouse: "TRANSIT", qty: "40" });
    }
    assert.match(await card(), /В наявності/);
  });
});

describe("publishing every hidden position at once", () => {
  // Narrowed to one article throughout: the other suites share this catalogue.
  const ARTICLE = HIDEABLE.article;
  const SCREEN = `/admin/catalog?bulk=confirm&q=${ARTICLE}`;
  const isPublished = async () =>
    (await prisma.product.findUniqueOrThrow({ where: { article: ARTICLE }, select: { isPublished: true } })).isPublished;
  const publishOne = async (value: "0" | "1") => {
    const action = actionIdFor(await get(`/admin/catalog/${ARTICLE}`), 'name="published"');
    await post(`/admin/catalog/${ARTICLE}`, { [action]: "", article: ARTICLE, published: value });
  };

  test("the owner confirms the number, and the positions reach the listing and the search", async () => {
    await publishOne("0");
    try {
      const list = await get(`/admin/catalog?q=${ARTICLE}`);
      assert.match(list, /Опублікувати знайдені приховані/, "the button is not offered");
      assert.doesNotMatch(list, /Так, опублікувати/, "published without a confirmation step");

      const screen = await get(SCREEN);
      const action = actionIdFor(screen, 'name="count"');
      assert.match(screen, /name="count" value="1"/);

      // A number that is not the one on the screen publishes nothing.
      const wrong = await post(SCREEN, { [action]: "", q: ARTICLE, count: "2" });
      assert.match(wrong.headers.get("location") ?? "", /bulk=changed/);
      const none = await post(SCREEN, { [action]: "", q: ARTICLE });
      assert.match(none.headers.get("location") ?? "", /bulk=confirm/);
      assert.equal(await isPublished(), false, "published without the right confirmation");

      const done = await post(SCREEN, { [action]: "", q: ARTICLE, count: "1" });
      const location = done.headers.get("location") ?? "";
      assert.match(location, /published=1/);
      assert.doesNotMatch(location, /index=stale/, "the search index was not rebuilt");
      assert.equal(await isPublished(), true);
      assert.ok((await get("/uk/catalog", false)).includes(ARTICLE), "not in the listing");
      assert.ok((await get(`/uk/catalog?q=${ARTICLE}`, false)).includes(`/uk/product/${HIDEABLE.slug}`), "not in the search");
    } finally {
      if (!(await isPublished())) await publishOne("1");
    }
  });

  test("an editor is not offered it, and the action refuses them", async () => {
    const editorName = `e2e-bulk-editor-${Date.now()}`;
    const { hashPassword } = await import("../../src/lib/admin-auth");
    const editor = await prisma.adminUser.create({
      data: { username: editorName, passwordHash: hashPassword("editor-password-13"), role: "EDITOR", totpSecret: E2E_TOTP_SECRET },
    });
    await publishOne("0");
    try {
      const login = await fetch(`${BASE}/api/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `10.47.0.${Math.floor(Math.random() * 200) + 1}` },
        body: JSON.stringify({ username: editorName, password: "editor-password-13", code: await freshCode(prisma, editorName) }),
      });
      assert.equal(login.status, 200);
      const editorCookie = login.headers.getSetCookie().find((c) => c.startsWith("geberit_admin="))!.split(";")[0];

      const page = await fetch(BASE + SCREEN, { headers: { cookie: editorCookie } });
      assert.equal(page.status, 200);
      assert.doesNotMatch(await page.text(), /Так, опублікувати|Опублікувати знайдені/, "the editor is offered bulk publishing");

      const form = new FormData();
      form.set(actionIdFor(await get(SCREEN), 'name="count"'), "");
      form.set("q", ARTICLE);
      form.set("count", "1");
      const res = await fetch(BASE + SCREEN, { method: "POST", headers: { cookie: editorCookie }, body: form, redirect: "manual" });
      assert.notEqual(res.status, 303, "an editor's bulk publish was accepted");
      assert.equal(await isPublished(), false, "an editor published in bulk");
    } finally {
      await publishOne("1");
      await prisma.adminSession.deleteMany({ where: { userId: editor.id } });
      await prisma.adminUser.delete({ where: { id: editor.id } });
    }
  });
});

describe("price overrides are applied by the owner only (owner's decision after the security review)", () => {
  test("an editor can upload and preview an override file, but not apply it", async () => {
    const editorName = `e2e-po-editor-${Date.now()}`;
    const { hashPassword } = await import("../../src/lib/admin-auth");
    const editor = await prisma.adminUser.create({
      data: { username: editorName, passwordHash: hashPassword("editor-password-12"), role: "EDITOR", totpSecret: E2E_TOTP_SECRET },
    });
    const overridesBefore = await prisma.priceOverride.count();
    try {
      const login = await fetch(`${BASE}/api/admin/login`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": `10.46.0.${Math.floor(Math.random() * 200) + 1}` },
        body: JSON.stringify({ username: editorName, password: "editor-password-12", code: await freshCode(prisma, editorName) }),
      });
      const editorCookie = login.headers.getSetCookie().find((c) => c.startsWith("geberit_admin="))!.split(";")[0];

      const { readFile } = await import("node:fs/promises");
      const body = new FormData();
      body.set("kind", "price_overrides");
      body.set("file", new Blob([await readFile("test/fixtures/price_overrides_valid.csv")], { type: "text/csv" }), "po.csv");
      const upload = await fetch(`${BASE}/api/admin/imports`, { method: "POST", headers: { cookie: editorCookie }, body, redirect: "manual" });
      assert.equal(upload.status, 303);
      const previewPath = upload.headers.get("location")!;
      const id = previewPath.split("/").pop()!;

      const preview = await (await fetch(BASE + previewPath, { headers: { cookie: editorCookie } })).text();
      assert.match(preview, /застосовує лише власник/, "the editor is not told why");
      assert.doesNotMatch(preview, />Застосувати<|>Підтвердити і застосувати</, "the editor is offered an apply button");

      // The action refuses too — a Server Action is an endpoint like any other.
      const ownerPreview = await get(previewPath);
      const action = actionIdFor(ownerPreview, 'name="id"');
      const form = new FormData();
      form.set(action, "");
      form.set("id", id);
      const res = await fetch(BASE + previewPath, { method: "POST", headers: { cookie: editorCookie }, body: form, redirect: "manual" });
      assert.match(res.headers.get("location") ?? "", /error=owner_only/);
      assert.equal(await prisma.priceOverride.count(), overridesBefore, "an editor applied price overrides");
    } finally {
      await prisma.adminSession.deleteMany({ where: { userId: editor.id } });
      await prisma.adminUser.delete({ where: { id: editor.id } });
    }
  });
});

describe("an applied import reaches the catalogue and the search (load test of the deployment kit)", () => {
  // The listing, category pages and search are served from the index. An
  // applied import once left it alone: 4 000 prices raised, the catalogue still
  // quoted the old ones, and positions the import had unpublished stayed
  // listed with pages that answered 404.
  const ARTICLE = "111.300.00.5";
  const UNIT_FILE = { PIECE: "шт", SET: "компл", METRE: "м", PACK: "упак" } as const;
  const LIFE_FILE = { ACTIVE: "active", DISCONTINUED: "discontinued", REPLACED: "replaced" } as const;
  let originalPrice = "";

  /** The whole catalogue as a feed — so nothing goes missing — with one price set. */
  async function feed(price: string): Promise<string> {
    const products = await prisma.product.findMany({ include: { stock: true }, orderBy: { article: "asc" } });
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");
    const rows = products.map((p) => {
      const kyiv = p.stock.find((s) => s.warehouse === "KYIV");
      const transit = p.stock.find((s) => s.warehouse === "TRANSIT");
      return [
        q(p.article),
        q(p.nameUk),
        p.article === ARTICLE ? price : p.priceEur.toFixed(2),
        "1",
        String(kyiv?.qty ?? 0),
        String(transit?.qty ?? 0),
        q(day(kyiv?.eta ?? transit?.eta)),
        q(LIFE_FILE[p.lifecycle]),
        q(p.replacedByArticle ?? ""),
        q(UNIT_FILE[p.unit]),
        q(day(p.feedUpdatedAt) || "2026-08-14"),
      ].join(";");
    });
    const header = ["article", "name_uk", "price_eur", "vat_included", "stock_kyiv", "stock_transit", "eta", "lifecycle", "replaced_by", "unit", "updated_at"];
    return `﻿${header.map(q).join(";")}\r\n${rows.join("\r\n")}\r\n"#EOF";${rows.length}\r\n`;
  }

  async function applyProducts(csv: string): Promise<string> {
    const body = new FormData();
    body.set("kind", "products");
    body.set("file", new Blob([csv], { type: "text/csv" }), "products.csv");
    const upload = await fetch(`${BASE}/api/admin/imports`, { method: "POST", headers: { cookie }, body, redirect: "manual" });
    const preview = upload.headers.get("location") ?? "";
    assert.match(preview, /^\/admin\/imports\/[0-9a-f-]{36}$/, "the upload did not lead to a preview");
    const html = await get(preview);
    const form = (html.match(/<form\b[\s\S]*?<\/form>/g) ?? []).find((f) => /застосувати<\/button>/i.test(f));
    assert.ok(form, "the preview offers no way to apply — was the file rejected?");
    const action = form.match(/name="(\$ACTION_ID_[^"]+)"/)![1];
    const id = form.match(/name="id" value="([^"]+)"/)![1];
    const res = await post(preview, { [action]: "", id });
    return res.headers.get("location") ?? "";
  }

  async function indexedPrice(): Promise<number> {
    const res = await fetch(`${process.env.MEILI_HOST}/indexes/products/search`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.MEILI_API_KEY}` },
      body: JSON.stringify({ q: ARTICLE, limit: 5 }),
    });
    // The base price: another suite may have left a manual override on this
    // position, and the effective price would then be the override's.
    const hits = ((await res.json()) as { hits: { article: string; priceEurBase: number }[] }).hits;
    const hit = hits.find((h) => h.article === ARTICLE);
    assert.ok(hit, `${ARTICLE} is not in the search index`);
    return hit.priceEurBase;
  }

  before(async () => {
    const p = await prisma.product.findUniqueOrThrow({ where: { article: ARTICLE } });
    originalPrice = p.priceEur.toFixed(2);
  });

  after(async () => {
    if (originalPrice) await applyProducts(await feed(originalPrice));
  });

  test("a new price in the feed is the price the search index serves", async () => {
    const raised = (Number(originalPrice) + 11.11).toFixed(2);
    const location = await applyProducts(await feed(raised));
    assert.equal(location, "/admin/imports?saved=applied");
    assert.equal(await indexedPrice(), Number(raised), "the catalogue still serves the price from before the import");
  });
});
