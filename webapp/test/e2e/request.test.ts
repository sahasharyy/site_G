/**
 * The request flow over HTTP (C5).
 *
 *   add a product -> cart -> submit the form -> a row in the database
 *   -> a message in the dev inbox
 *
 * and the rule the roadmap states in as many words: six requests in a minute
 * from one address are not all accepted.
 *
 * Driven with plain `fetch` and no browser, deliberately. The forms are Server
 * Action forms, which React renders as an ordinary POST with a hidden action
 * id; if that flow needed JavaScript, these requests would not work at all, so
 * this suite doubles as proof that the cart is usable without it.
 *
 *   npm run test:e2e   (needs the app running, and a database)
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { readdir, mkdir, readFile } from "node:fs/promises";
import { PrismaClient } from "../../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";
const INBOX = process.env.DEV_INBOX_DIR ?? "var/dev-inbox";

let prisma: PrismaClient;

before(async () => {
  const connectionString = process.env.DATABASE_URL;
  assert.ok(connectionString, "DATABASE_URL is required — this checks a real write");
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  await mkdir(INBOX, { recursive: true });
});

after(async () => {
  await prisma?.$disconnect();
});

/** Cookies, kept by hand: the cart and the flash both live in them. */
class Jar {
  private jar = new Map<string, string>();

  absorb(res: Response): void {
    for (const raw of res.headers.getSetCookie()) {
      const [pair] = raw.split(";");
      const at = pair.indexOf("=");
      const name = pair.slice(0, at).trim();
      const value = pair.slice(at + 1);
      // An expiry in the past is a deletion.
      if (/expires=Thu, 01 Jan 1970/i.test(raw) || /max-age=0/i.test(raw)) this.jar.delete(name);
      else this.jar.set(name, value);
    }
  }

  header(): string {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  get(name: string): string | undefined {
    return this.jar.get(name);
  }
}

async function get(path: string, jar: Jar, extra: Record<string, string> = {}): Promise<string> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { cookie: jar.header(), ...extra },
    redirect: "manual",
  });
  jar.absorb(res);
  return res.text();
}

/** The hidden field React puts in a Server Action form. */
function actionId(html: string): string {
  const m = html.match(/name="(\$ACTION_ID_[^"]+)"/);
  assert.ok(m, "no Server Action id in the form — the page did not render one");
  return m[1];
}

async function post(
  path: string,
  jar: Jar,
  fields: Record<string, string>,
  extra: Record<string, string> = {}
): Promise<Response> {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) body.set(k, v);
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { cookie: jar.header(), ...extra },
    body,
    redirect: "manual",
  });
  jar.absorb(res);
  return res;
}

async function firstProductSlug(): Promise<string> {
  const xml = await (await fetch(`${BASE}/sitemap/uk.xml`)).text();
  const m = xml.match(/<loc>[^<]*\/uk\/product\/([^<]+)<\/loc>/);
  assert.ok(m, "no product in the sitemap to add to a cart");
  return m[1];
}

async function inboxFiles(): Promise<string[]> {
  try {
    return (await readdir(INBOX)).filter((f) => f.endsWith(".eml"));
  } catch {
    return [];
  }
}

describe("the cart, without a browser", () => {
  test("adding a product sets a cart and sends you somewhere real", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const html = await get(`/uk/product/${slug}`, jar);

    const article = html.match(/name="article" value="([^"]+)"/)?.[1];
    assert.ok(article, "the product page has no add-to-cart form");

    const res = await post(
      `/uk/product/${slug}`,
      jar,
      { [actionId(html)]: "", article, locale: "uk", next: "/uk/cart", qty: "3" }
    );

    // 303 is the progressive-enhancement path: a POST answered with a redirect,
    // so a reload cannot add the item twice.
    assert.equal(res.status, 303, "a form post must be answered with a redirect");
    assert.match(res.headers.get("location") ?? "", /\/uk\/cart$/);
    assert.ok(jar.get("cart"), "no cart cookie was set");

    const cart = await get("/uk/cart", jar);
    assert.ok(cart.includes(article), "the article is not in the cart");
    assert.match(cart, /Ціна орієнтовна/, "the indicative-price notice is required in the cart");
  });

  test("the cart cookie is httpOnly — a script cannot rewrite what is ordered", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const html = await get(`/uk/product/${slug}`, jar);
    const article = html.match(/name="article" value="([^"]+)"/)![1];
    const res = await post(`/uk/product/${slug}`, jar, {
      [actionId(html)]: "",
      article,
      locale: "uk",
      next: "/uk/cart",
      qty: "1",
    });
    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith("cart="));
    assert.ok(setCookie, "no cart cookie");
    assert.match(setCookie, /HttpOnly/i);
  });

  test("quantity and removal work as plain form posts", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const productHtml = await get(`/uk/product/${slug}`, jar);
    const article = productHtml.match(/name="article" value="([^"]+)"/)![1];
    await post(`/uk/product/${slug}`, jar, {
      [actionId(productHtml)]: "",
      article,
      locale: "uk",
      next: "/uk/cart",
      qty: "2",
    });

    // The cart page carries several action forms; each control has its own id.
    const cartHtml = await get("/uk/cart", jar);
    const ids = [...cartHtml.matchAll(/name="(\$ACTION_ID_[^"]+)"/g)].map((m) => m[1]);
    assert.ok(ids.length >= 2, "the cart should offer both an update and a remove");

    // Whichever of the two ids is the quantity form, one of them changes it.
    let changed = false;
    for (const id of new Set(ids)) {
      await post("/uk/cart", jar, { [id]: "", article, locale: "uk", qty: "7" });
      if (jar.get("cart")?.includes("%3A7") || jar.get("cart")?.includes(":7")) {
        changed = true;
        break;
      }
    }
    assert.ok(changed, "no form on the cart page changed the quantity");
  });
});

describe("a request reaches the manager", () => {
  test("form to database to inbox", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const productHtml = await get(`/uk/product/${slug}`, jar);
    const article = productHtml.match(/name="article" value="([^"]+)"/)![1];
    await post(`/uk/product/${slug}`, jar, {
      [actionId(productHtml)]: "",
      article,
      locale: "uk",
      next: "/uk/cart",
      qty: "2",
    });

    const before = new Set(await inboxFiles());
    const formHtml = await get("/uk/request", jar);

    // A distinct name, so the assertion cannot pass on someone else's row.
    const name = `E2E ${Date.now()}`;
    // A fresh address too: confirmation copies are limited per recipient.
    const email = `e2e-${Date.now()}@example.com`;
    const res = await post(
      "/uk/request",
      jar,
      {
        [actionId(formHtml)]: "",
        locale: "uk",
        name,
        phone: "+380 67 000 11 22",
        email,
        company: "ТОВ Тест",
        edrpou: "12345678",
        ship: "NP",
        city: "Львів",
        branch: "Відділення №1",
        comment: "e2e",
      },
      // A fresh address, so this test is not blocked by another one's traffic.
      { "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 200) + 1}` }
    );

    assert.equal(res.status, 303);
    const location = res.headers.get("location") ?? "";
    assert.match(location, /\/uk\/request\/sent\?no=/);

    const no = decodeURIComponent(new URL(location, BASE).searchParams.get("no") ?? "");
    assert.match(no, /^ЗВ-\d{6}-[A-Z2-9]{4}$/, `unexpected request number: ${no}`);

    // The row, with its lines.
    const stored = await prisma.orderRequest.findUnique({
      where: { no },
      include: { items: true },
    });
    assert.ok(stored, "the request was not written to the database");
    assert.equal(stored.name, name);
    assert.equal(stored.status, "NEW");
    assert.equal(stored.ship, "NP");
    assert.equal(stored.branch, "Відділення №1");
    // Only the fields Nova Poshta needs: no street address was collected.
    assert.equal(stored.address, null);
    assert.equal(stored.items.length, 1);
    assert.equal(stored.items[0].articleSnap, article);
    assert.equal(stored.items[0].qty, 2);

    // The mail. Two messages: the manager's copy and the customer's.
    const after = (await inboxFiles()).filter((f) => !before.has(f));
    assert.ok(after.length >= 2, `expected two messages, found ${after.length}`);
    const bodies = await Promise.all(after.map((f) => readFile(`${INBOX}/${f}`, "utf8")));
    const managerCopy = bodies.find((b) => b.includes(name) && b.includes("+380 67 000 11 22"));
    assert.ok(managerCopy, "the manager's copy is missing or has no contact details in it");
    assert.match(managerCopy, /Ціни орієнтовні/, "the indicative-price notice must be in the email");
    assert.ok(managerCopy.includes(article), "the manager's copy does not list the article");
    // The customer's copy carries nothing the sender typed (threat assessment):
    // the address is theirs to choose, so their text would reach anyone.
    const customerCopy = bodies.find((b) => b.includes(`To: ${email}`));
    assert.ok(customerCopy, "the customer's copy is missing");
    assert.ok(!customerCopy.includes(name), "the customer's copy repeats the name typed into the form");
    assert.ok(customerCopy.includes(article), "the customer's copy does not list the article");

    // The cart is emptied, so a reload cannot send the same lines again.
    const cartAfter = await get("/uk/cart", jar);
    assert.match(cartAfter, /Кошик порожній/);

    // The confirmation page shows the number and nothing personal.
    const sent = await get(`/uk/request/sent?no=${encodeURIComponent(no)}`, jar);
    assert.ok(sent.includes(no));
    assert.ok(!sent.includes("+380 67 000 11 22"), "the confirmation page leaks a phone number");
    assert.ok(!sent.includes(name), "the confirmation page leaks the customer's name");

    // And it shows no text a link's author chose (penetration test).
    const forged = "ЗВ-1. Оплатіть на картку 4444 5555 6666 7777";
    const spoofed = await get(`/uk/request/sent?no=${encodeURIComponent(forged)}`, jar);
    assert.ok(!spoofed.includes("4444 5555"), "the confirmation page repeats text from its URL");
  });

  test("an invalid form comes back filled in, with the mistakes marked", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const productHtml = await get(`/uk/product/${slug}`, jar);
    const article = productHtml.match(/name="article" value="([^"]+)"/)![1];
    await post(`/uk/product/${slug}`, jar, {
      [actionId(productHtml)]: "",
      article,
      locale: "uk",
      next: "/uk/cart",
      qty: "1",
    });

    const formHtml = await get("/uk/request", jar);
    const res = await post(
      "/uk/request",
      jar,
      {
        [actionId(formHtml)]: "",
        locale: "uk",
        name: "Тарас",
        phone: "123", // too few digits
        ship: "NP",
        city: "Львів",
        branch: "№5",
      },
      { "x-forwarded-for": `10.1.0.${Math.floor(Math.random() * 200) + 1}` }
    );
    assert.equal(res.status, 303);

    const back = await get("/uk/request", jar);
    assert.match(back, /Перевірте значення/, "the bad phone number is not reported");
    assert.ok(back.includes('value="Тарас"'), "the form did not come back filled in");
    assert.ok(back.includes('value="123"'), "the rejected value was thrown away");

    // Read once: a reload must not show the error again.
    const again = await get("/uk/request", jar);
    assert.ok(!again.includes("Перевірте значення"), "the error persisted past one render");
  });

  // QA H2: the values used to ride in the cookie, which a browser drops over
  // ~4 KB. A comment of 1 500 Ukrainian characters — 2 000 are allowed — plus
  // one typo elsewhere came back as an empty form.
  test("a long comment and one mistake: everything comes back, and none of it rides in the cookie", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const productHtml = await get(`/uk/product/${slug}`, jar);
    const article = productHtml.match(/name="article" value="([^"]+)"/)![1];
    await post(`/uk/product/${slug}`, jar, { [actionId(productHtml)]: "", article, locale: "uk", next: "/uk/cart", qty: "1" });

    const comment = "Потрібна консультація щодо монтажу. ".repeat(52).slice(0, 1900);
    const formHtml = await get("/uk/request", jar);
    const res = await post(
      "/uk/request",
      jar,
      {
        [actionId(formHtml)]: "",
        locale: "uk",
        name: "Олександра Коваленко-Шевчук",
        phone: "067-12",
        ship: "COURIER",
        city: "Івано-Франківськ",
        address: "вул. Незалежності, 1, кв. 2",
        comment,
      },
      { "x-forwarded-for": `10.2.0.${Math.floor(Math.random() * 200) + 1}` }
    );
    assert.equal(res.status, 303);

    const flash = jar.get("request_flash") ?? "";
    assert.ok(flash.length > 0 && flash.length < 600, `the flash cookie should be small, got ${flash.length} chars`);
    assert.ok(!Buffer.from(decodeURIComponent(flash), "base64").toString("utf8").includes("Олександра"), "personal data in the cookie");

    const back = await get("/uk/request", jar);
    assert.match(back, /Перевірте значення/);
    assert.ok(back.includes('value="Олександра Коваленко-Шевчук"'), "the name was lost");
    assert.ok(back.includes('value="Івано-Франківськ"'), "the city was lost");
    assert.ok(back.includes(comment.slice(0, 200)), "the comment was lost");
    assert.ok(back.includes(comment.slice(-100)), "the comment came back cut short");
  });

  test("the fields carry the server's limits, and delivery fields say which method needs them", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const productHtml = await get(`/uk/product/${slug}`, jar);
    const article = productHtml.match(/name="article" value="([^"]+)"/)![1];
    await post(`/uk/product/${slug}`, jar, { [actionId(productHtml)]: "", article, locale: "uk", next: "/uk/cart", qty: "1" });
    const html = await get("/uk/request", jar);
    assert.match(html, /<textarea[^>]*maxLength="2000"[^>]*name="comment"|<textarea[^>]*name="comment"[^>]*maxLength="2000"/);
    assert.match(html, /name="name"[^>]*maxLength="120"|maxLength="120"[^>]*name="name"/);
    // QA M4: these were labelled "optional" and then refused when empty.
    assert.match(html, /Відділення[\s\S]{0,200}для Нової Пошти/);
    assert.match(html, /Адреса[\s\S]{0,200}для кур&#x27;єра|Адреса[\s\S]{0,200}для кур'єра/);
    assert.doesNotMatch(html, /Місто[\s\S]{0,120}необов/);
  });
});

describe("the form is not a spam relay", () => {
  test("six requests in a minute from one address are not all accepted", async () => {
    const ip = `10.9.9.${Math.floor(Math.random() * 200) + 1}`;
    const jar = new Jar();
    const slug = await firstProductSlug();
    const productHtml = await get(`/uk/product/${slug}`, jar);
    const article = productHtml.match(/name="article" value="([^"]+)"/)![1];

    const statuses: string[] = [];
    for (let i = 1; i <= 6; i++) {
      // A fresh line each time, so every attempt is a valid, sendable request
      // and only the limiter can be what stops the sixth.
      await post(`/uk/product/${slug}`, jar, {
        [actionId(productHtml)]: "",
        article,
        locale: "uk",
        next: "/uk/cart",
        qty: "1",
      });
      const formHtml = await get("/uk/request", jar);
      const res = await post(
        "/uk/request",
        jar,
        {
          [actionId(formHtml)]: "",
          locale: "uk",
          name: `Spam ${i}`,
          phone: "+380 67 000 00 00",
          ship: "PICKUP",
        },
        { "x-forwarded-for": ip }
      );
      statuses.push(res.headers.get("location") ?? "");
      // Clear the flash so the next iteration starts clean.
      await get("/uk/request", jar);
    }

    const accepted = statuses.filter((l) => l.includes("/request/sent")).length;
    assert.equal(accepted, 5, `five should be accepted, ${accepted} were`);
    assert.ok(
      statuses[5].includes("/uk/request") && !statuses[5].includes("sent"),
      "the sixth request was not turned away"
    );
  });
});

describe("the request form's bot trap (threat assessment)", () => {
  test("a submission that fills the hidden field is answered as accepted and nothing is kept", async () => {
    const jar = new Jar();
    const slug = await firstProductSlug();
    const productHtml = await get(`/uk/product/${slug}`, jar);
    const article = productHtml.match(/name="article" value="([^"]+)"/)![1];
    await post(`/uk/product/${slug}`, jar, { [actionId(productHtml)]: "", article, locale: "uk", next: "/uk/cart", qty: "1" });
    const formHtml = await get("/uk/request", jar);
    assert.match(formHtml, /name="contact_ref"/, "the form has no trap field");

    const name = `Bot ${Date.now()}`;
    const res = await post(
      "/uk/request",
      jar,
      { [actionId(formHtml)]: "", locale: "uk", name, phone: "+380 67 000 11 22", ship: "PICKUP", contact_ref: "http://spam.example" },
      { "x-forwarded-for": `10.0.1.${Math.floor(Math.random() * 200) + 1}` }
    );
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "/uk/request/sent");
    assert.equal(await prisma.orderRequest.count({ where: { name } }), 0, "the bot's request was saved");
  });
});

describe("confirmation copies are limited per recipient (threat assessment)", () => {
  test("a fourth request to one address in an hour is saved and reaches the manager, but sends no copy", async () => {
    const email = `limit-${Date.now()}@example.com`;
    const before = new Set(await inboxFiles());
    const names: string[] = [];
    for (let i = 0; i < 4; i++) {
      const jar = new Jar();
      const slug = await firstProductSlug();
      const productHtml = await get(`/uk/product/${slug}`, jar);
      const article = productHtml.match(/name="article" value="([^"]+)"/)![1];
      await post(`/uk/product/${slug}`, jar, { [actionId(productHtml)]: "", article, locale: "uk", next: "/uk/cart", qty: "1" });
      const formHtml = await get("/uk/request", jar);
      const name = `Limit ${Date.now()} ${i}`;
      names.push(name);
      const res = await post(
        "/uk/request",
        jar,
        { [actionId(formHtml)]: "", locale: "uk", name, phone: "+380 67 000 11 22", email, ship: "PICKUP" },
        { "x-forwarded-for": `10.0.2.${Math.floor(Math.random() * 200) + 1}` }
      );
      assert.match(res.headers.get("location") ?? "", /\/uk\/request\/sent\?no=/);
    }
    assert.equal(await prisma.orderRequest.count({ where: { name: { in: names } } }), 4, "every request is saved");
    const fresh = (await inboxFiles()).filter((f) => !before.has(f));
    const bodies = await Promise.all(fresh.map((f) => readFile(`${INBOX}/${f}`, "utf8")));
    assert.equal(bodies.filter((b) => b.includes(`To: ${email}`)).length, 3, "copies to one address");
    assert.equal(bodies.filter((b) => names.some((n) => b.includes(n))).length, 4, "manager copies");
  });
});
