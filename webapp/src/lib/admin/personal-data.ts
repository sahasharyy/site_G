/**
 * Retention, erasure and the access journal for customer requests (D3).
 *
 * A request carries the only personal data this site holds: a name, a phone
 * number, sometimes an email, invoicing details and a delivery address. Four
 * rules govern it, and all four are implemented here rather than described in a
 * privacy page — legal pages without technical controls underneath them are
 * worth nothing.
 *
 * **Minimisation** happens at the point of write, in `request-form.ts`: only
 * the fields the chosen delivery method needs are stored at all.
 *
 * **Retention** is enforced at *read* time as well as by the purge job. A
 * request past its window is excluded from every query the panel makes, so the
 * promise holds on the day it falls due even if the scheduled task has not run.
 * Relying on cron alone makes the rule only as true as the last successful run.
 *
 * **Erasure** removes the personal columns and keeps the rest. The number,
 * date, status and lines identify a transaction, not a person, so a manager's
 * history does not develop holes.
 *
 * **The journal** records who read a request, and lives in a table of its own
 * so that it survives the record being erased.
 */

import type { PrismaClient, Prisma } from "@/generated/prisma/client";

/**
 * How long a request keeps its personal data.
 *
 * A year by default: long enough that a manager can look back at last season's
 * enquiries, short enough that the site does not accumulate strangers' phone
 * numbers indefinitely. Configurable, because the right answer is a legal
 * decision the company makes, not one this code should fix.
 */
export const RETENTION_DAYS = Number.parseInt(process.env.REQUEST_RETENTION_DAYS ?? "365", 10);

/** The oldest `createdAt` that may still show personal data. */
export function retentionCutoff(now: Date = new Date(), days: number = RETENTION_DAYS): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

/**
 * The `where` fragment every listing or count of requests must include.
 *
 * A fragment to spread rather than a wrapper function, because a wrapper is
 * easy to forget to call and a missing spread is visible in review — and a
 * count that omits it says "5 new" while the list it links to shows 4.
 */
export function withinRetention(now: Date = new Date()): Prisma.OrderRequestWhereInput {
  return { createdAt: { gte: retentionCutoff(now) } };
}

/** True when a request is past its window and must no longer be reachable. */
export function isExpired(createdAt: Date, now: Date = new Date()): boolean {
  return createdAt.getTime() < retentionCutoff(now).getTime();
}

// ── The journal ──────────────────────────────────────────────────────────────

export type AccessAction = "VIEW" | "STATUS_CHANGE" | "ERASE" | "EXPIRE" | "DELETE";

/**
 * Record that somebody touched a request's personal data.
 *
 * Never throws. A journal that can fail a page render is a journal that gets
 * removed the first time it causes an outage; one that fails quietly is still
 * there tomorrow.
 */
export async function recordAccess(
  prisma: PrismaClient,
  entry: {
    requestId: string | null;
    requestNo: string;
    actor: string;
    action: AccessAction;
    ip?: string | null;
  }
): Promise<void> {
  try {
    await prisma.requestAccess.create({
      data: {
        requestId: entry.requestId,
        requestNo: entry.requestNo,
        actor: entry.actor,
        action: entry.action,
        ip: entry.ip?.slice(0, 64) ?? null,
      },
    });
  } catch {
    // Deliberately swallowed — see above.
  }
}

/** The journal for one request, newest first. */
export async function accessLogFor(prisma: PrismaClient, requestId: string) {
  return prisma.requestAccess.findMany({
    where: { requestId },
    orderBy: { at: "desc" },
    take: 100,
  });
}

// ── Erasure ──────────────────────────────────────────────────────────────────

/**
 * The columns erasure clears, named once so nothing is quietly missed. A test
 * asserts this list matches the columns that exist, so a field added later
 * cannot slip past erasure unnoticed.
 */
export const PERSONAL_FIELDS = [
  "name",
  "phone",
  "email",
  "company",
  "edrpou",
  "city",
  "branch",
  "address",
  "comment",
] as const;

const CLEARED = Object.fromEntries(PERSONAL_FIELDS.map((f) => [f, null])) as Record<
  (typeof PERSONAL_FIELDS)[number],
  null
>;

/**
 * Erase one request's personal data, keeping the business record.
 *
 * Idempotent: erasing an already-erased request changes nothing and is not an
 * error, so a retry after a timeout is safe. Returns false for an unknown id.
 */
export async function erasePersonalData(
  prisma: PrismaClient,
  requestId: string,
  by: { actor: string; action: "ERASE" | "EXPIRE"; ip?: string | null }
): Promise<boolean> {
  const request = await prisma.orderRequest.findUnique({
    where: { id: requestId },
    select: { id: true, no: true, anonymizedAt: true },
  });
  if (!request) return false;

  if (request.anonymizedAt === null) {
    await prisma.orderRequest.update({
      where: { id: requestId },
      data: { ...CLEARED, anonymizedAt: new Date() },
    });
  }

  await recordAccess(prisma, {
    requestId: request.id,
    requestNo: request.no,
    actor: by.actor,
    action: by.action,
    ip: by.ip ?? null,
  });
  return true;
}

// ── The scheduled sweep ──────────────────────────────────────────────────────

export interface PurgeReport {
  cutoff: string;
  erased: number;
  /** Already erased before this run; reported so the figure is honest. */
  alreadyErased: number;
}

/**
 * Erase every request past the retention window.
 *
 * Read-time filtering already hides these; this is what makes the data
 * actually *go* rather than merely stop being displayed. Data that is only
 * hidden is still in the next database dump.
 */
export async function purgeExpired(
  prisma: PrismaClient,
  now: Date = new Date(),
  days: number = RETENTION_DAYS,
  actor = "retention"
): Promise<PurgeReport> {
  const cutoff = retentionCutoff(now, days);
  const expired = await prisma.orderRequest.findMany({
    where: { createdAt: { lt: cutoff } },
    select: { id: true, anonymizedAt: true },
  });

  let erased = 0;
  let alreadyErased = 0;
  for (const request of expired) {
    if (request.anonymizedAt !== null) {
      alreadyErased++;
      continue;
    }
    await erasePersonalData(prisma, request.id, { actor, action: "EXPIRE" });
    erased++;
  }
  return { cutoff: cutoff.toISOString(), erased, alreadyErased };
}
