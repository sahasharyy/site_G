/**
 * Applying price overrides (contract §8a).
 *
 * This file exists separately from apply.ts because overrides are the one
 * import a human must look at before it lands. The contract is blunt about why:
 * the file is small, written by hand, and creates a second source of truth for
 * price. Three safeguards come with it — a mandatory preview, an expiry date,
 * and an admin screen listing every active override — and two of them are
 * enforced here.
 *
 * A full `products` import does not clear these rows. That is the entire point
 * of them, and apply.ts has no code path that touches this table.
 */

import type { PrismaClient } from "@/generated/prisma/client";
import { ImportApplyError, type ApplyOutcome } from "./apply";
import { createSnapshot, type SearchIndexSnapshotter } from "./snapshot";
import { PRICE_OVERRIDE_THRESHOLDS } from "./dictionaries";
import type { ValidationResult } from "./types";

export interface ApplyPriceOverridesOptions {
  fileName: string;
  /** Who confirmed the preview. There is no unattended path. */
  confirmedBy: string;
  /**
   * Articles whose line the human explicitly re-confirmed after seeing it
   * flagged. Required for every line over the 30 % threshold, and for every
   * line whose change could not be measured at all.
   */
  confirmedArticles?: string[];
  search?: SearchIndexSnapshotter;
  timeoutMs?: number;
}

const date = (v: string) => (v && v.trim() !== "" ? new Date(`${v.trim()}T00:00:00.000Z`) : null);

/**
 * Write a confirmed price-override file.
 *
 * Refuses: a file validation rejected (which includes the 25 %-of-lines block),
 * a file with no named confirmer, and a file where any flagged line has not
 * been re-confirmed by article. A slipped decimal point is exactly what the
 * flag catches, so waving one through has to be an explicit act naming the
 * article, never a blanket "yes".
 */
export async function applyPriceOverrides(
  prisma: PrismaClient,
  result: ValidationResult,
  opts: ApplyPriceOverridesOptions
): Promise<ApplyOutcome> {
  if (result.kind !== "price_overrides") {
    throw new ImportApplyError(`applyPriceOverrides was given a ${result.kind} file`);
  }
  if (result.verdict === "rejected") {
    throw new ImportApplyError("This file was rejected by validation and cannot be applied");
  }
  if (!opts.confirmedBy) {
    throw new ImportApplyError(
      "Price overrides are never applied unattended — the preview must be confirmed by a named user"
    );
  }

  const preview = result.preview ?? [];
  const confirmed = new Set(opts.confirmedArticles ?? []);

  const unconfirmedOverThreshold = preview
    .filter((p) => p.exceedsThreshold && !confirmed.has(p.article))
    .map((p) => `${p.article} (${(p.deltaRatio! * 100).toFixed(1)} %)`);
  if (unconfirmedOverThreshold.length > 0) {
    throw new ImportApplyError(
      `These lines change by more than ${PRICE_OVERRIDE_THRESHOLDS.line * 100} % and were not re-confirmed: ` +
        unconfirmedOverThreshold.join(", ")
    );
  }

  // An unmeasurable change is at least as dangerous as a large one: it is what
  // a slipped decimal looks like when the current price is unknown.
  const unconfirmedUnverifiable = preview
    .filter((p) => p.unverifiable && !confirmed.has(p.article))
    .map((p) => p.article);
  if (unconfirmedUnverifiable.length > 0) {
    throw new ImportApplyError(
      "These lines have no current price to check against and were not re-confirmed: " +
        unconfirmedUnverifiable.join(", ")
    );
  }

  return prisma.$transaction(
    async (tx) => {
      const snapshotId = await createSnapshot(tx, "price_overrides", {
        createdBy: opts.confirmedBy,
        search: opts.search,
      });

      let created = 0;
      let updated = 0;

      for (const row of result.rows) {
        const data = {
          priceEur: row.values.price_eur.trim(),
          validUntil: date(row.values.valid_until),
          rateOverride: row.values.rate_override.trim() === "" ? null : row.values.rate_override.trim(),
          comment: row.values.comment.trim() === "" ? null : row.values.comment.trim(),
          createdBy: opts.confirmedBy,
          createdAt: new Date(),
        };

        // One active override per article: a new file for the same article
        // replaces the previous one rather than stacking (contract §8a.4).
        const existing = await tx.priceOverride.findUnique({ where: { article: row.article } });
        if (existing) {
          await tx.priceOverride.update({ where: { article: row.article }, data });
          updated++;
        } else {
          await tx.priceOverride.create({ data: { article: row.article, ...data } });
          created++;
        }
      }

      const log = await tx.importLog.create({
        data: {
          kind: "PRICE_OVERRIDES",
          fileName: opts.fileName,
          status: "APPLIED",
          finishedAt: new Date(),
          createdBy: opts.confirmedBy,
          rowsTotal: result.rowsTotal,
          rowsAccepted: result.rowsAccepted,
          rowsRejected: result.rowsRejected,
          ...(result.issues.length > 0 ? { errors: result.issues as never } : {}),
          snapshotId,
        },
        select: { id: true },
      });

      return { logId: log.id, snapshotId, created, updated, missing: 0 };
    },
    { timeout: opts.timeoutMs ?? 60_000, maxWait: 10_000 }
  );
}

/**
 * Remove an override by hand (contract §8a.4, the second of the three ways one
 * ends). Expiry by date needs no sweep — it is decided at read time in
 * pricing.ts, so a lapsed override stops applying the moment the day turns.
 */
export async function clearPriceOverride(prisma: PrismaClient, article: string): Promise<void> {
  await prisma.priceOverride.deleteMany({ where: { article } });
}

/**
 * Every override currently in force, open-ended ones first.
 *
 * The admin panel needs this ordering specifically: an override with no expiry
 * date is the likeliest source of silent drift from the accounting system, and
 * it is the one nobody remembers to review.
 */
export async function listActiveOverrides(prisma: PrismaClient, now: Date = new Date()) {
  return prisma.priceOverride.findMany({
    where: { OR: [{ validUntil: null }, { validUntil: { gte: startOfDayUtc(now) } }] },
    orderBy: [{ validUntil: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }],
    include: { product: { select: { article: true, nameUk: true, priceEur: true } } },
  });
}

function startOfDayUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
