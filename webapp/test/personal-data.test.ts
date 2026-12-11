/**
 * Retention, erasure and the access journal (D3).
 *
 * The brief's two checks: a request past the retention window does not appear
 * in listings and is erased by the scheduled task; opening a request leaves an
 * entry in the journal. Against a real database, because the point of the rule
 * is what is actually stored afterwards.
 */

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";
import {
  PERSONAL_FIELDS,
  accessLogFor,
  erasePersonalData,
  isExpired,
  purgeExpired,
  recordAccess,
  retentionCutoff,
  withinRetention,
} from "../src/lib/admin/personal-data";

let db: TestDatabase;
const DAY = 24 * 60 * 60 * 1000;

before(async () => {
  db = await createTestDatabase("geberit_test_personal_data");
});
after(async () => {
  await db.drop();
});
beforeEach(async () => {
  await db.prisma.requestAccess.deleteMany();
  await db.prisma.orderRequestItem.deleteMany();
  await db.prisma.orderRequest.deleteMany();
});

async function aRequest(opts: { no: string; ageDays: number }) {
  return db.prisma.orderRequest.create({
    data: {
      no: opts.no,
      createdAt: new Date(Date.now() - opts.ageDays * DAY),
      name: "Олег Петренко",
      phone: "+380 67 123 45 67",
      email: "oleg@example.com",
      company: "ТОВ Будмайстер",
      edrpou: "12345678",
      ship: "NP",
      city: "Львів",
      branch: "Відділення №12",
      comment: "до п'ятниці",
      items: {
        create: [{ articleSnap: "115.770.SI.5", nameSnap: "Sigma20", priceEurSnap: "142.00", qty: 2 }],
      },
    },
  });
}

describe("the retention window", () => {
  test("a request past the window is excluded from listings", async () => {
    await aRequest({ no: "FRESH", ageDays: 10 });
    await aRequest({ no: "OLD", ageDays: 400 });
    const listed = await db.prisma.orderRequest.findMany({ where: withinRetention(), select: { no: true } });
    assert.deepEqual(listed.map((r) => r.no), ["FRESH"], "an expired request is still being listed");
  });

  test("a count with the filter agrees with the listing", async () => {
    // The dashboard bug this guards against: a count without the filter says
    // "5 new" while the list it links to shows 4.
    await aRequest({ no: "FRESH", ageDays: 10 });
    await aRequest({ no: "OLD", ageDays: 400 });
    const counted = await db.prisma.orderRequest.count({ where: { ...withinRetention(), status: "NEW" } });
    const listed = await db.prisma.orderRequest.findMany({ where: { ...withinRetention(), status: "NEW" } });
    assert.equal(counted, listed.length);
    assert.equal(counted, 1);
  });

  test("the cutoff is the configured number of days back", () => {
    const now = new Date("2026-09-08T00:00:00Z");
    assert.equal(retentionCutoff(now, 365).toISOString(), "2025-09-08T00:00:00.000Z");
  });

  test("expiry is decided by age, both sides of the line", () => {
    const now = new Date("2026-09-08T12:00:00Z");
    assert.equal(isExpired(new Date("2026-09-07T12:00:00Z"), now), false);
    assert.equal(isExpired(new Date("2025-09-09T12:00:00Z"), now), false, "one day inside");
    assert.equal(isExpired(new Date("2025-09-07T12:00:00Z"), now), true, "one day outside");
  });
});

describe("the scheduled sweep", () => {
  test("erases what is past the window and leaves the rest alone", async () => {
    const fresh = await aRequest({ no: "FRESH", ageDays: 10 });
    const old = await aRequest({ no: "OLD", ageDays: 400 });

    const report = await purgeExpired(db.prisma);
    assert.equal(report.erased, 1);

    const after = await db.prisma.orderRequest.findMany();
    const erased = after.find((r) => r.id === old.id)!;
    const kept = after.find((r) => r.id === fresh.id)!;

    for (const field of PERSONAL_FIELDS) {
      assert.equal(erased[field as keyof typeof erased], null, `${field} survived the purge`);
    }
    assert.ok(erased.anonymizedAt instanceof Date);
    assert.equal(erased.no, "OLD");
    assert.equal(erased.status, "NEW");
    assert.equal(await db.prisma.orderRequestItem.count({ where: { requestId: old.id } }), 1);
    assert.equal(kept.name, "Олег Петренко");
    assert.equal(kept.anonymizedAt, null);
  });

  test("running twice changes nothing the second time", async () => {
    await aRequest({ no: "OLD", ageDays: 400 });
    const first = await purgeExpired(db.prisma);
    const second = await purgeExpired(db.prisma);
    assert.equal(first.erased, 1);
    assert.equal(second.erased, 0);
    assert.equal(second.alreadyErased, 1);
  });

  test("the sweep is journalled, so an automatic erasure is not invisible", async () => {
    const old = await aRequest({ no: "OLD", ageDays: 400 });
    await purgeExpired(db.prisma);
    const journal = await accessLogFor(db.prisma, old.id);
    assert.equal(journal.length, 1);
    assert.equal(journal[0].action, "EXPIRE");
    assert.equal(journal[0].actor, "retention");
  });
});

describe("erasure on the customer's request", () => {
  test("removes the personal columns and keeps the record", async () => {
    const request = await aRequest({ no: "R1", ageDays: 5 });
    assert.equal(await erasePersonalData(db.prisma, request.id, { actor: "olena", action: "ERASE" }), true);
    const after = await db.prisma.orderRequest.findUniqueOrThrow({ where: { id: request.id } });
    for (const field of PERSONAL_FIELDS) {
      assert.equal(after[field as keyof typeof after], null, `${field} was not erased`);
    }
    assert.equal(after.no, "R1");
    assert.ok(after.anonymizedAt);
  });

  test("erasing twice is not an error and does not move the timestamp", async () => {
    const request = await aRequest({ no: "R1", ageDays: 5 });
    await erasePersonalData(db.prisma, request.id, { actor: "olena", action: "ERASE" });
    const first = (await db.prisma.orderRequest.findUniqueOrThrow({ where: { id: request.id } })).anonymizedAt;
    await erasePersonalData(db.prisma, request.id, { actor: "olena", action: "ERASE" });
    const second = (await db.prisma.orderRequest.findUniqueOrThrow({ where: { id: request.id } })).anonymizedAt;
    assert.deepEqual(first, second);
  });

  test("erasing an unknown request reports it rather than pretending", async () => {
    assert.equal(await erasePersonalData(db.prisma, "no-such-id", { actor: "olena", action: "ERASE" }), false);
  });
});

describe("the access journal", () => {
  test("opening a request leaves an entry naming who and when", async () => {
    const request = await aRequest({ no: "R1", ageDays: 1 });
    await recordAccess(db.prisma, {
      requestId: request.id, requestNo: request.no, actor: "olena", action: "VIEW", ip: "198.51.100.7",
    });
    const journal = await accessLogFor(db.prisma, request.id);
    assert.equal(journal.length, 1);
    assert.equal(journal[0].actor, "olena");
    assert.equal(journal[0].action, "VIEW");
    assert.equal(journal[0].ip, "198.51.100.7");
  });

  test("the journal outlives the request it describes", async () => {
    // If deleting a request also deleted the record of who read it, the
    // journal would be worthless in the one situation it exists for.
    const request = await aRequest({ no: "R1", ageDays: 1 });
    await recordAccess(db.prisma, { requestId: request.id, requestNo: request.no, actor: "olena", action: "VIEW" });
    await db.prisma.orderRequest.delete({ where: { id: request.id } });
    const surviving = await db.prisma.requestAccess.findMany();
    assert.equal(surviving.length, 1, "the journal was deleted with the request");
    assert.equal(surviving[0].requestId, null);
    assert.equal(surviving[0].requestNo, "R1");
  });

  test("a journal failure never takes the page down with it", async () => {
    await assert.doesNotReject(() =>
      recordAccess(db.prisma, {
        requestId: "nonexistent-id-violating-the-foreign-key", requestNo: "R1", actor: "olena", action: "VIEW",
      })
    );
  });

  test("an absurd IP is truncated rather than stored whole", async () => {
    const request = await aRequest({ no: "R1", ageDays: 1 });
    await recordAccess(db.prisma, {
      requestId: request.id, requestNo: request.no, actor: "olena", action: "VIEW", ip: "1".repeat(500),
    });
    const [entry] = await accessLogFor(db.prisma, request.id);
    assert.ok((entry.ip?.length ?? 0) <= 64);
  });
});

describe("what is stored at all", () => {
  test("the personal field list matches the columns that exist", async () => {
    // A field added to the schema and quietly missed by erasure makes "we
    // delete your data" untrue by omission rather than by intent.
    const request = await aRequest({ no: "R1", ageDays: 1 });
    const row = await db.prisma.orderRequest.findUniqueOrThrow({ where: { id: request.id } });
    const nonPersonal = new Set(["id", "no", "createdAt", "status", "ship", "anonymizedAt"]);
    const columns = Object.keys(row).filter((k) => !nonPersonal.has(k));
    assert.deepEqual([...columns].sort(), [...PERSONAL_FIELDS].sort());
  });
});
