/**
 * The cart cookie, the request form's rules, and the rate limiter (C5).
 *
 * All three are pure, so they are tested directly rather than through a
 * browser: what a browser round-trip would add here is latency, not confidence.
 * The flow itself — add, submit, stored, mailed — is checked over HTTP in
 * test/e2e/request.test.ts.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  parse,
  serialise,
  withAdded,
  withQuantity,
  withRemoved,
  totalQuantity,
  MAX_LINES,
  MAX_QTY,
} from "../src/lib/cart/cookie";
import { validateRequest, requestNumber, isRequestNumber } from "../src/lib/cart/request-form";
import {
  RateLimiter,
  clientIp,
  clientIpConfigProblem,
  limitKey,
  loginFailed,
  loginLimiter,
  loginSucceeded,
} from "../src/lib/rate-limit";

// ── The cookie ───────────────────────────────────────────────────────────────

describe("the cart cookie", () => {
  test("survives a round trip, articles and all", () => {
    const lines = [
      { article: "115.770.SI.5", qty: 2 },
      { article: "111.300.00.5", qty: 1 },
    ];
    assert.deepEqual(parse(serialise(lines)), lines);
  });

  test("an article keeps its dots — it is never treated as a number", () => {
    const [line] = parse("115.770.SI.5:4");
    assert.equal(line.article, "115.770.SI.5");
    assert.equal(line.qty, 4);
  });

  test("a corrupt cookie degrades to what can be read, never throws", () => {
    // A cookie that throws would take down every page that renders a header.
    assert.deepEqual(parse("garbage"), []);
    assert.deepEqual(parse(undefined), []);
    assert.deepEqual(parse("115.770.SI.5:notanumber"), []);
    assert.deepEqual(parse("|::|"), []);
    assert.deepEqual(parse("115.770.SI.5:2|broken|111.300.00.5:1"), [
      { article: "115.770.SI.5", qty: 2 },
      { article: "111.300.00.5", qty: 1 },
    ]);
  });

  test("a quantity below one is not a line", () => {
    assert.deepEqual(parse("115.770.SI.5:0"), []);
    assert.deepEqual(parse("115.770.SI.5:-3"), []);
  });

  test("adding the same article again adds to it rather than duplicating it", () => {
    let cart = withAdded([], "115.770.SI.5", 2);
    cart = withAdded(cart, "115.770.SI.5", 3);
    assert.equal(cart.length, 1);
    assert.equal(cart[0].qty, 5);
  });

  test("quantities and line counts are capped, so the cookie stays sendable", () => {
    const capped = withAdded([], "115.770.SI.5", 100000);
    assert.equal(capped[0].qty, MAX_QTY);

    let many: { article: string; qty: number }[] = [];
    for (let i = 0; i < MAX_LINES + 10; i++) many = withAdded(many, `ART.${i}`, 1);
    assert.equal(many.length, MAX_LINES);
  });

  test("setting a quantity to zero removes the line", () => {
    const cart = [{ article: "115.770.SI.5", qty: 3 }];
    assert.deepEqual(withQuantity(cart, "115.770.SI.5", 0), []);
    assert.deepEqual(withRemoved(cart, "115.770.SI.5"), []);
  });

  test("the header count is the sum of quantities, not the number of lines", () => {
    assert.equal(
      totalQuantity([
        { article: "A", qty: 3 },
        { article: "B", qty: 4 },
      ]),
      7
    );
  });
});

// ── The request form ─────────────────────────────────────────────────────────

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const VALID = {
  name: "Олег Петренко",
  phone: "+380 67 123 45 67",
  ship: "NP",
  city: "Львів",
  branch: "Відділення №12",
};

describe("the request form", () => {
  test("accepts what a manager needs to call back and raise an invoice", () => {
    const r = validateRequest(form(VALID), 1);
    assert.equal(r.ok, true);
    assert.equal(r.value?.name, "Олег Петренко");
    assert.equal(r.value?.ship, "NP");
  });

  test("a name and a phone are required; everything else is not", () => {
    assert.equal(validateRequest(form({ ...VALID, name: "" }), 1).errors.name, "required");
    assert.equal(validateRequest(form({ ...VALID, phone: "" }), 1).errors.phone, "required");
    assert.equal(validateRequest(form(VALID), 1).errors.email, undefined);
    assert.equal(validateRequest(form(VALID), 1).errors.company, undefined);
  });

  test("a phone is judged by how many digits it has, not how it is punctuated", () => {
    for (const phone of ["+380671234567", "067 123 45 67", "(067) 123-45-67"]) {
      assert.equal(validateRequest(form({ ...VALID, phone }), 1).ok, true, phone);
    }
    assert.equal(validateRequest(form({ ...VALID, phone: "123" }), 1).errors.phone, "invalid");
  });

  test("an empty cart is refused — a request with no lines is not a request", () => {
    assert.equal(validateRequest(form(VALID), 0).errors.cart, "empty");
  });

  test("each delivery method asks for the address it actually needs", () => {
    // Nova Poshta wants a city and a branch.
    assert.equal(validateRequest(form({ ...VALID, branch: "" }), 1).errors.branch, "required");
    // A courier wants a street, and does not want a branch.
    const courier = { name: VALID.name, phone: VALID.phone, ship: "COURIER", city: "Львів" };
    assert.equal(validateRequest(form(courier), 1).errors.address, "required");
    // Collection wants neither.
    const pickup = validateRequest(form({ name: VALID.name, phone: VALID.phone, ship: "PICKUP" }), 1);
    assert.equal(pickup.ok, true);
  });

  test("only the chosen method's address is stored", () => {
    // A customer who fills in a street, then switches to collection, must not
    // leave their home address in the database.
    const r = validateRequest(
      form({ name: VALID.name, phone: VALID.phone, ship: "PICKUP", city: "Львів", address: "вул. Рудненська 8" }),
      1
    );
    assert.equal(r.ok, true);
    assert.equal(r.value?.address, null);
    assert.equal(r.value?.city, null);
    assert.equal(r.value?.branch, null);
  });

  test("a branch is not kept when a courier is chosen, nor an address for Nova Poshta", () => {
    const np = validateRequest(form({ ...VALID, address: "вул. Рудненська 8" }), 1);
    assert.equal(np.value?.address, null);
    assert.equal(np.value?.branch, "Відділення №12");

    const courier = validateRequest(
      form({ name: VALID.name, phone: VALID.phone, ship: "COURIER", city: "Львів", address: "вул. Рудненська 8", branch: "Відділення №12" }),
      1
    );
    assert.equal(courier.value?.branch, null);
    assert.equal(courier.value?.address, "вул. Рудненська 8");
  });

  test("an unknown delivery method is not accepted from the wire", () => {
    assert.equal(validateRequest(form({ ...VALID, ship: "TELEPORT" }), 1).errors.ship, "required");
  });

  test("ЄДРПОУ is eight digits, an entrepreneur's number ten, nothing else", () => {
    assert.equal(validateRequest(form({ ...VALID, edrpou: "12345678" }), 1).ok, true);
    assert.equal(validateRequest(form({ ...VALID, edrpou: "1234567890" }), 1).ok, true);
    assert.equal(validateRequest(form({ ...VALID, edrpou: "12345" }), 1).errors.edrpou, "invalid");
    assert.equal(validateRequest(form({ ...VALID, edrpou: "ТОВ-12345678" }), 1).errors.edrpou, "invalid");
  });

  test("email is optional but must look like one when given", () => {
    assert.equal(validateRequest(form({ ...VALID, email: "" }), 1).ok, true);
    assert.equal(validateRequest(form({ ...VALID, email: "oleg@example.com" }), 1).ok, true);
    assert.equal(validateRequest(form({ ...VALID, email: "not-an-email" }), 1).errors.email, "invalid");
  });

  test("oversized fields are refused rather than truncated into the database", () => {
    assert.equal(validateRequest(form({ ...VALID, name: "x".repeat(500) }), 1).errors.name, "too_long");
    assert.equal(validateRequest(form({ ...VALID, comment: "x".repeat(5000) }), 1).errors.comment, "too_long");
  });

  test("values are trimmed, so a stray space is not stored as a name", () => {
    const r = validateRequest(form({ ...VALID, name: "  Олег  " }), 1);
    assert.equal(r.value?.name, "Олег");
  });
});

describe("the request number", () => {
  test("carries the date and is not sequential", () => {
    const no = requestNumber(new Date(Date.UTC(2026, 8, 8)), () => 0);
    assert.match(no, /^ЗВ-260908-[A-Z2-9]{4}$/);
  });

  test("avoids characters a person reads back wrongly", () => {
    // No I/O/0/1: a request number is quoted down the phone.
    for (let i = 0; i < 200; i++) {
      const tail = requestNumber(new Date(), Math.random).split("-")[2];
      assert.ok(!/[IO01]/.test(tail), `ambiguous character in ${tail}`);
    }
  });

  test("the confirmation page recognises its own numbers and nothing else (penetration test)", () => {
    for (let i = 0; i < 200; i++) assert.ok(isRequestNumber(requestNumber(new Date(), Math.random)));
    for (const forged of [
      "ЗВ-1. Оплатіть на картку 4444 5555 6666 7777",
      "<script>alert(1)</script>",
      "ЗВ-261201-BMFG ",
      "ЗВ-261201-BMF0",
      "ZV-261201-BMFG",
      "ЗВ-261201-bmfg",
      "",
      undefined,
    ]) {
      assert.equal(isRequestNumber(forged), false, String(forged));
    }
  });
});

describe("what a rate limit counts under (load test of the deployment kit)", () => {
  test("an IPv4 address is itself", () => {
    assert.equal(limitKey("203.0.113.9"), "203.0.113.9");
    assert.equal(limitKey("::ffff:203.0.113.9"), "203.0.113.9");
  });

  test("every address in one IPv6 /64 is one caller", () => {
    const keys = new Set(
      ["2001:db8:1:2::1", "2001:db8:1:2:aaaa:bbbb:cccc:dddd", "2001:0db8:0001:0002:0:0:0:ffff", "2001:DB8:1:2::9%eth0"].map(limitKey),
    );
    assert.deepEqual([...keys], ["2001:db8:1:2::/64"]);
  });

  test("another /64 is another caller", () => {
    assert.notEqual(limitKey("2001:db8:1:2::1"), limitKey("2001:db8:1:3::1"));
    assert.equal(limitKey("::1"), "0:0:0:0::/64");
  });

  test("what does not parse is counted as given", () => {
    for (const odd of ["unknown", "1:2:3", "1::2::3", "zzzz::1", "64:ff9b::1.2.3.4"]) assert.equal(limitKey(odd), odd);
  });
});

describe("sign-in attempts (penetration test of the deployment kit)", () => {
  /** One attempt as the route makes it: counted first, then failed or succeeded. */
  function attempt(ip: string, username: string, correct: boolean, now: number): boolean {
    if (!loginLimiter.check(ip, now).allowed) return false;
    if (correct) loginSucceeded(ip, username, now);
    else loginFailed(ip, username, now);
    return true;
  }

  test("signing in to one's own account does not buy more guesses at another's", () => {
    const ip = "198.51.100.7";
    const t = 5_000_000;
    let guesses = 0;
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 9; i++) if (attempt(ip, "admin", false, t)) guesses++;
      attempt(ip, "editor1", true, t);
    }
    assert.equal(guesses, 10, "27 guesses were tried; only the first 10 may be answered");
  });

  test("a person who mistypes their own password and then gets it right starts afresh", () => {
    const ip = "198.51.100.8";
    const t = 5_000_000;
    attempt(ip, "editor1", false, t);
    attempt(ip, "editor1", false, t);
    attempt(ip, "editor1", true, t);
    assert.equal(loginLimiter.used(ip, t), 0);
  });

  test("a success forgives only its own account's failures", () => {
    const ip = "198.51.100.9";
    const t = 5_000_000;
    for (let i = 0; i < 4; i++) attempt(ip, "admin", false, t);
    attempt(ip, "editor1", false, t);
    attempt(ip, "editor1", true, t);
    assert.equal(loginLimiter.used(ip, t), 4, "the four failures at admin must remain");
  });
});

// ── The rate limiter ─────────────────────────────────────────────────────────

describe("the rate limiter", () => {
  test("five a minute pass and the sixth does not", () => {
    const limiter = new RateLimiter({ limit: 5, windowMs: 60_000 });
    const t = 1_000_000;
    for (let i = 1; i <= 5; i++) {
      assert.equal(limiter.check("1.2.3.4", t).allowed, true, `request ${i} should pass`);
    }
    assert.equal(limiter.check("1.2.3.4", t).allowed, false, "the sixth must be blocked");
  });

  test("the window reopens, so a block is not permanent", () => {
    const limiter = new RateLimiter({ limit: 5, windowMs: 60_000 });
    const t = 1_000_000;
    for (let i = 0; i < 6; i++) limiter.check("1.2.3.4", t);
    assert.equal(limiter.check("1.2.3.4", t + 60_001).allowed, true);
  });

  test("one address being blocked does not block another", () => {
    const limiter = new RateLimiter({ limit: 5, windowMs: 60_000 });
    const t = 1_000_000;
    for (let i = 0; i < 6; i++) limiter.check("1.2.3.4", t);
    assert.equal(limiter.check("5.6.7.8", t).allowed, true);
  });
});

describe("deciding who the caller is", () => {
  const h = (v?: string) => new Headers(v ? { "x-forwarded-for": v } : {});

  test("takes the entry our own proxy wrote, not the one the client sent", () => {
    // The client pre-filled the header to get a fresh bucket per request; our
    // proxy appended what it actually saw. Only the latter is usable.
    assert.equal(clientIp(h("203.0.113.9, 198.51.100.7")), "198.51.100.7");
  });

  test("a caller cannot mint a new key by adding hops", () => {
    const keys = new Set([
      clientIp(h("1.1.1.1, 198.51.100.7")),
      clientIp(h("2.2.2.2, 198.51.100.7")),
      clientIp(h("3.3.3.3, 4.4.4.4, 198.51.100.7")),
    ]);
    assert.equal(keys.size, 1, "forged hops must not change the rate-limit key");
    assert.deepEqual([...keys], ["198.51.100.7"]);
  });

  test("no usable address means one shared bucket, not a free pass", () => {
    assert.equal(clientIp(h()), "unknown");
  });
});

describe("the caller's address cannot be chosen by the caller (security review)", () => {
  const H = (o: Record<string, string>) => new Headers(o);

  test("X-Real-IP is never trusted — rotating it used to defeat the login limiter", () => {
    const keys = new Set(
      ["198.51.100.1", "198.51.100.2", "198.51.100.3"].map((ip) =>
        clientIp(H({ "x-real-ip": ip, "x-geberit-peer": "203.0.113.50" }), 0)
      )
    );
    assert.deepEqual([...keys], ["203.0.113.50"]);
  });

  test("exposed directly (0 proxies), a forged X-Forwarded-For is ignored for the TCP peer", () => {
    assert.equal(clientIp(H({ "x-forwarded-for": "6.6.6.6", "x-geberit-peer": "203.0.113.50" }), 0), "203.0.113.50");
  });

  test("callers without any header are told apart by their peer — no shared bucket to lock everyone out", () => {
    assert.notEqual(
      clientIp(H({ "x-geberit-peer": "203.0.113.50" }), 0),
      clientIp(H({ "x-geberit-peer": "203.0.113.51" }), 0)
    );
  });

  test("behind a proxy that wrote nothing, the peer is used, not a client-chosen value", () => {
    assert.equal(clientIp(H({ "x-geberit-peer": "10.0.0.2" }), 1), "10.0.0.2");
  });

  test("the startup check names both misconfigurations", () => {
    assert.match(clientIpConfigProblem({} as unknown as NodeJS.ProcessEnv)!, /TRUSTED_PROXY_COUNT is not set/);
    assert.match(clientIpConfigProblem({ TRUSTED_PROXY_COUNT: "0" } as unknown as NodeJS.ProcessEnv)!, /peer-address\.cjs is not loaded/);
    assert.equal(clientIpConfigProblem({ TRUSTED_PROXY_COUNT: "1" } as unknown as NodeJS.ProcessEnv), null);
  });
});
