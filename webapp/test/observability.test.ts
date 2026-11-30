import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  authHeader,
  buildEvent,
  captureException,
  envelopeUrl,
  parseDsn,
  parseStack,
  scrub,
  scrubPath,
  serializeEnvelope,
} from "../src/lib/observability/sentry";
import { Analytics, ga4Id } from "../src/components/analytics";

const DSN = "https://abc123@o42.ingest.sentry.io/4507";

describe("the Sentry DSN", () => {
  test("parses into the envelope endpoint and auth header", () => {
    const dsn = parseDsn(DSN)!;
    assert.equal(envelopeUrl(dsn), "https://o42.ingest.sentry.io/api/4507/envelope/");
    assert.match(authHeader(dsn), /sentry_version=7, sentry_key=abc123/);
  });

  test("keeps a path prefix (self-hosted Sentry behind a path)", () => {
    assert.equal(envelopeUrl(parseDsn("https://k@sentry.example.com/errors/7")!), "https://sentry.example.com/errors/api/7/envelope/");
  });

  test("rejects what is not a DSN", () => {
    for (const bad of [undefined, "", "not a url", "https://o42.ingest.sentry.io/4507", "https://k@host/notanumber", "ftp://k@host/1"]) {
      assert.equal(parseDsn(bad), null, String(bad));
    }
  });
});

describe("what an error report carries", () => {
  test("no query string, fragment, headers, cookies or body — method and path only", () => {
    const event = buildEvent(new Error("boom"), {
      path: "/uk/request/sent?no=R-2026-0001&phone=0671234567#top",
      method: "POST",
      routePath: "/[locale]/request/sent",
      routeType: "render",
    });
    assert.deepEqual(event.request, { method: "POST", url: "/uk/request/sent" });
    const json = JSON.stringify(event);
    assert.doesNotMatch(json, /0671234567|R-2026-0001|cookie|headers|user|ip_address/i);
    assert.equal(event.transaction, "/[locale]/request/sent");
    assert.equal(event.tags.route_type, "render");
  });

  test("emails and phone numbers are scrubbed from the message", () => {
    assert.equal(
      scrub('Unique constraint failed for "ivan.petrenko@example.com.ua" and +38 (067) 123-45-67'),
      'Unique constraint failed for "[email]" and [number]'
    );
  });

  test("short numbers — articles, years, line numbers — survive", () => {
    assert.equal(scrub("article 115.770.SI.5 at line 42 in 2026"), "article 115.770.SI.5 at line 42 in 2026");
  });

  test("scrubPath drops everything after ? or #", () => {
    assert.equal(scrubPath("/uk/catalog?q=sigma"), "/uk/catalog");
    assert.equal(scrubPath(undefined), undefined);
  });

  test("the stack becomes frames, oldest first, library frames marked", () => {
    const frames = parseStack(
      "Error: x\n    at inner (/app/src/lib/a.ts:10:5)\n    at outer (/app/node_modules/next/b.js:20:7)\n    at node:internal/c:1:1"
    );
    assert.deepEqual(
      frames.map((f) => [f.function, f.lineno, f.in_app]),
      [["?", 1, false], ["outer", 20, false], ["inner", 10, true]]
    );
  });

  test("the envelope is three lines, and the declared length is the payload's bytes", () => {
    const dsn = parseDsn(DSN)!;
    const event = buildEvent(new Error("помилка"), {}, { eventId: "e".repeat(32), now: new Date(0) });
    const [header, item, payload] = serializeEnvelope(event, dsn, new Date(0)).split("\n");
    assert.equal(JSON.parse(header).event_id, "e".repeat(32));
    assert.equal(JSON.parse(item).type, "event");
    assert.equal(JSON.parse(item).length, Buffer.byteLength(payload));
    assert.equal(JSON.parse(payload).exception.values[0].value, "помилка");
  });
});

describe("delivery", () => {
  test("without a DSN nothing is sent", async () => {
    let called = false;
    const sent = await captureException(new Error("x"), {}, {
      dsn: "",
      fetch: (async () => { called = true; return new Response(null); }) as typeof fetch,
    });
    assert.equal(sent, false);
    assert.equal(called, false);
  });

  test("with a DSN it posts the envelope to Sentry", async () => {
    let url = "";
    let init: RequestInit | undefined;
    const sent = await captureException(new Error("x"), { path: "/uk" }, {
      dsn: DSN,
      fetch: (async (u: string, i: RequestInit) => { url = u; init = i; return new Response(null, { status: 200 }); }) as unknown as typeof fetch,
    });
    assert.equal(sent, true);
    assert.equal(url, "https://o42.ingest.sentry.io/api/4507/envelope/");
    assert.equal((init!.headers as Record<string, string>)["Content-Type"], "application/x-sentry-envelope");
    assert.ok(init!.signal, "a request with no timeout can hang the failing request behind it");
  });

  test("a failing or refusing Sentry never throws", async () => {
    const down = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    const refusing = (async () => new Response(null, { status: 429 })) as unknown as typeof fetch;
    assert.equal(await captureException(new Error("x"), {}, { dsn: DSN, fetch: down }), false);
    assert.equal(await captureException(new Error("x"), {}, { dsn: DSN, fetch: refusing }), false);
  });
});

describe("Google Analytics", () => {
  test("renders nothing without an ID", () => {
    assert.equal(Analytics({ id: null }), null);
  });

  test("renders the tag with a valid ID", () => {
    const html = renderToStaticMarkup(Analytics({ id: "G-ABC123XYZ" })!);
    assert.match(html, /googletagmanager\.com\/gtag\/js\?id=G-ABC123XYZ/);
    assert.match(html, /gtag\('config','G-ABC123XYZ',\{anonymize_ip:true\}\)/);
  });

  test("an ID that is not an ID never reaches the script", () => {
    for (const bad of ["G-1');alert(1);//", "UA-12345-1", "g-abc123", "G-</script>"]) {
      assert.equal(ga4Id(bad), null, bad);
      assert.equal(Analytics({ id: bad }), null, bad);
    }
  });
});
