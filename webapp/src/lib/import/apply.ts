/**
 * Applying a validated import (contract §2 and §10).
 *
 * Three rules govern everything below.
 *
 * **The feed is a full snapshot.** An article present in the file is created or
 * updated; an article absent from it is marked `missingInFeed`, unpublished and
 * counted — but never deleted. Three consecutive absences flag it for a human.
 * Nothing in this file deletes a Product, ever.
 *
 * **Automatic data cannot overwrite manual data.** The update payload for an
 * existing product lists the columns the feed owns and no others. `isPublished`,
 * `categoryId`, `collection`, `isSparePart`, Content and PriceOverride are not
 * in it and cannot be reached from here. The one deliberate exception is the
 * unpublish that the contract requires when an article vanishes from the feed:
 * this code may set `isPublished` to false, never to true.
 *
 * **Everything happens in one transaction, behind one snapshot.** The snapshot
 * is taken first, inside the same transaction, so a failure halfway through
 * leaves neither a half-written catalogue nor an orphaned snapshot.
 */

import type { PrismaClient } from "@/generated/prisma/client";
import { buildCategorySlug, buildProductSlug, disambiguate, normalizeArticle } from "./identity";
import { createSnapshot, type Db, type SearchIndexSnapshotter } from "./snapshot";
import type { ImportKind, ParsedRow, ValidationResult } from "./types";

export class ImportApplyError extends Error {}

export interface ApplyOptions {
  fileName: string;
  /** Who confirmed the run. Required when the verdict is `needs_confirmation`. */
  confirmedBy?: string;
  search?: SearchIndexSnapshotter;
  /** Milliseconds; a 4 000-row catalogue needs more than Prisma's 5 s default. */
  timeoutMs?: number;
}

export interface ApplyOutcome {
  logId: string;
  snapshotId: string;
  created: number;
  updated: number;
  /** Articles absent from this feed, now unpublished (products only). */
  missing: number;
}

// ── Enum mapping: file spelling → schema ─────────────────────────────────────

const UNIT: Record<string, "PIECE" | "SET" | "METRE" | "PACK"> = {
  шт: "PIECE",
  компл: "SET",
  м: "METRE",
  упак: "PACK",
};
const LIFECYCLE: Record<string, "ACTIVE" | "DISCONTINUED" | "REPLACED"> = {
  active: "ACTIVE",
  discontinued: "DISCONTINUED",
  replaced: "REPLACED",
};
const MEDIA_TYPE: Record<string, "PHOTO" | "SCHEME" | "MANUAL" | "DATASHEET"> = {
  photo: "PHOTO",
  scheme: "SCHEME",
  manual: "MANUAL",
  datasheet: "DATASHEET",
};

const date = (v: string) => (v && v.trim() !== "" ? new Date(`${v.trim()}T00:00:00.000Z`) : null);
const int = (v: string) => {
  const n = Number((v ?? "").trim() === "" ? 0 : v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

// ── products ─────────────────────────────────────────────────────────────────

async function applyProducts(db: Db, rows: ParsedRow[]) {
  let created = 0;
  let updated = 0;

  const existing = await db.product.findMany({ select: { id: true, article: true, slug: true } });
  const byArticle = new Map(existing.map((p) => [p.article, p]));
  const takenSlugs = new Set(existing.map((p) => p.slug));

  for (const row of rows) {
    const v = row.values;
    const prev = byArticle.get(row.article);

    // Columns the feed owns. Anything absent from this object is manual data
    // and is left exactly as the admin panel left it.
    const automatic = {
      nameUk: v.name_uk.trim(),
      priceEur: v.price_eur.trim(),
      lifecycle: LIFECYCLE[v.lifecycle.trim()],
      replacedByArticle: v.replaced_by.trim() === "" ? null : v.replaced_by.trim(),
      unit: UNIT[v.unit.trim()],
      feedUpdatedAt: date(v.updated_at),
      // Present in this feed, so no longer missing.
      missingInFeed: false,
      missingFeedCount: 0,
    };

    let productId: string;

    if (prev) {
      await db.product.update({ where: { id: prev.id }, data: automatic });
      productId = prev.id;
      updated++;
    } else {
      // The slug is generated here, once, and never recomputed: renaming a
      // product must not move its URL (contract §3).
      const slug = disambiguate(buildProductSlug(row.article, automatic.nameUk), takenSlugs);
      takenSlugs.add(slug);
      const p = await db.product.create({
        data: {
          article: row.article,
          articleNormalized: normalizeArticle(row.article),
          slug,
          ...automatic,
          // isPublished is not set: it defaults to false, and a new position
          // stays invisible until a human looks at it.
        },
        select: { id: true },
      });
      productId = p.id;
      created++;
    }

    // Stock is replaced wholesale — the feed is authoritative for quantities.
    const eta = date(v.eta);
    for (const [warehouse, qty] of [
      ["KYIV", int(v.stock_kyiv)],
      ["TRANSIT", int(v.stock_transit)],
    ] as const) {
      await db.stock.upsert({
        where: { productId_warehouse: { productId, warehouse } },
        create: { productId, warehouse, qty, eta },
        update: { qty, eta },
      });
    }
  }

  // Full-snapshot semantics: whatever the feed did not mention is missing.
  // Unpublished, counted, flagged for review at three — but never deleted.
  const present = rows.map((r) => r.article);
  const missingRows = await db.product.findMany({
    where: { article: { notIn: present } },
    select: { id: true, missingFeedCount: true },
  });
  for (const m of missingRows) {
    await db.product.update({
      where: { id: m.id },
      data: {
        missingInFeed: true,
        missingFeedCount: m.missingFeedCount + 1,
        // The single case where an import touches the publication flag. It may
        // only ever clear it: nothing here can publish a position.
        isPublished: false,
      },
    });
  }

  return { created, updated, missing: missingRows.length };
}

// ── categories ───────────────────────────────────────────────────────────────

async function applyCategories(db: Db, rows: ParsedRow[]) {
  let created = 0;
  let updated = 0;

  const existingCats = await db.category.findMany({ select: { id: true, path: true, slug: true } });
  const byPath = new Map(existingCats.map((c) => [c.path, c.id]));
  const takenSlugs = new Set(existingCats.map((c) => c.slug));

  /** Create the chain of ancestors for a path, returning the leaf's id. */
  async function ensurePath(path: string): Promise<string> {
    const segments = path.split("/").map((s) => s.trim());
    let parentId: string | null = null;
    let accumulated = "";

    for (let i = 0; i < segments.length; i++) {
      accumulated = i === 0 ? segments[i] : `${accumulated}/${segments[i]}`;
      const found = byPath.get(accumulated);
      if (found) {
        parentId = found;
        continue;
      }
      const slug = disambiguate(buildCategorySlug(segments[i]), takenSlugs);
      takenSlugs.add(slug);
      const cat: { id: string } = await db.category.create({
        data: { path: accumulated, slug, nameUk: segments[i], level: i + 1, parentId },
        select: { id: true },
      });
      byPath.set(accumulated, cat.id);
      parentId = cat.id;
    }
    return parentId!;
  }

  for (const row of rows) {
    const categoryId = await ensurePath(row.values.category_path.trim());
    const product = await db.product.findUnique({ where: { article: row.article }, select: { id: true } });
    if (!product) continue; // validation guarantees it exists; belt and braces

    await db.product.update({
      where: { id: product.id },
      data: {
        categoryId,
        collection: row.values.collection.trim() === "" ? null : row.values.collection.trim(),
        isSparePart: row.values.is_spare_part.trim() === "1",
      },
    });
    updated++;
  }

  created = byPath.size - existingCats.length;
  return { created, updated, missing: 0 };
}

// ── attributes / media / translations ────────────────────────────────────────

/**
 * These files are authoritative for the articles they mention and silent about
 * the rest. Rows are replaced per article rather than globally, so importing a
 * partial attributes file does not wipe attributes it never spoke about.
 */
async function replacePerArticle(
  db: Db,
  rows: ParsedRow[],
  build: (productId: string, row: ParsedRow) => Record<string, unknown>,
  table: "attribute" | "media" | "translation",
  entityIsProduct = true
) {
  const articles = Array.from(new Set(rows.map((r) => r.article)));
  const products = await db.product.findMany({
    where: { article: { in: articles } },
    select: { id: true, article: true },
  });
  const idByArticle = new Map(products.map((p) => [p.article, p.id]));

  const client = db as unknown as Record<
    string,
    { deleteMany: (a: unknown) => Promise<unknown>; createMany: (a: unknown) => Promise<unknown> }
  >;

  const productIds = Array.from(idByArticle.values());
  if (productIds.length > 0) {
    await client[table].deleteMany(
      entityIsProduct
        ? { where: { productId: { in: productIds } } }
        : { where: { entityType: "PRODUCT", entityId: { in: productIds } } }
    );
  }

  const data = rows
    .map((r) => {
      const pid = idByArticle.get(r.article);
      return pid ? build(pid, r) : null;
    })
    .filter((d): d is Record<string, unknown> => d !== null);

  if (data.length > 0) await client[table].createMany({ data });
  return { created: data.length, updated: 0, missing: 0 };
}

// ── entry point ──────────────────────────────────────────────────────────────

/**
 * Write a validated import, behind a snapshot, in one transaction.
 *
 * Refuses a rejected file outright. A file that needs confirmation is refused
 * unless a confirming user is named — the contract's "wait for a human" is
 * enforced here rather than left to whoever calls this.
 */
export async function applyImport(
  prisma: PrismaClient,
  result: ValidationResult,
  opts: ApplyOptions
): Promise<ApplyOutcome> {
  if (result.verdict === "rejected") {
    throw new ImportApplyError("This file was rejected by validation and cannot be applied");
  }
  if (result.verdict === "needs_confirmation" && !opts.confirmedBy) {
    throw new ImportApplyError(
      "This file stopped for confirmation (volume anomaly or mandatory preview) — applying it requires naming who confirmed"
    );
  }
  if (result.kind === "price_overrides") {
    throw new ImportApplyError("Price overrides are applied by their own flow (A5), not here");
  }

  const kind: ImportKind = result.kind;

  return prisma.$transaction(
    async (tx) => {
      const snapshotId = await createSnapshot(tx, kind, {
        createdBy: opts.confirmedBy,
        search: opts.search,
      });

      let counts: { created: number; updated: number; missing: number };
      switch (kind) {
        case "products":
          counts = await applyProducts(tx, result.rows);
          break;
        case "categories":
          counts = await applyCategories(tx, result.rows);
          break;
        case "attributes":
          counts = await replacePerArticle(
            tx,
            result.rows,
            (productId, r) => ({
              productId,
              key: r.values.attr_key.trim(),
              value: r.values.attr_value.trim(),
              unit: r.values.unit.trim() === "" ? null : r.values.unit.trim(),
            }),
            "attribute"
          );
          break;
        case "media": {
          // Media rows are replaced wholesale, which would throw away the
          // mirroring bookkeeping stored on them — and re-mirroring some 8 000
          // images at four sizes is not something to do because a routine
          // media file was re-imported with nothing changed in it.
          //
          // Carried across by (productId, url): the storage key is
          // content-addressed from the URL, so an unchanged URL still has its
          // derivatives in the bucket. A URL that changed inherits nothing —
          // derivatives belong to the URL that produced them.
          const mirrored = await tx.media.findMany({
            where: { mirroredAt: { not: null } },
            select: { productId: true, url: true, storageKey: true, mirroredAt: true, width: true, height: true, variants: true },
          });

          counts = await replacePerArticle(
            tx,
            result.rows,
            (productId, r) => ({
              productId,
              url: r.values.url.trim(),
              sortOrder: int(r.values.sort_order),
              type: MEDIA_TYPE[r.values.type.trim()],
            }),
            "media"
          );

          for (const row of mirrored) {
            await tx.media.updateMany({
              where: { productId: row.productId, url: row.url },
              data: {
                storageKey: row.storageKey,
                mirroredAt: row.mirroredAt,
                width: row.width,
                height: row.height,
                variants: row.variants,
              },
            });
          }
          break;
        }
        case "translations":
          counts = await replacePerArticle(
            tx,
            result.rows,
            (productId, r) => ({
              entityType: "PRODUCT",
              entityId: productId,
              locale: r.values.locale.trim(),
              field: r.values.field.trim(),
              value: r.values.value,
            }),
            "translation",
            false
          );
          break;
        default:
          throw new ImportApplyError(`No writer for ${kind}`);
      }

      const log = await tx.importLog.create({
        data: {
          kind: kind.toUpperCase() as never,
          fileName: opts.fileName,
          status: "APPLIED",
          finishedAt: new Date(),
          createdBy: opts.confirmedBy ?? null,
          rowsTotal: result.rowsTotal,
          rowsAccepted: result.rowsAccepted,
          rowsRejected: result.rowsRejected,
          ...(result.issues.length > 0 ? { errors: result.issues as never } : {}),
          ...(result.anomalies ? { anomalies: result.anomalies as never } : {}),
          snapshotId,
        },
        select: { id: true },
      });

      return { logId: log.id, snapshotId, ...counts };
    },
    { timeout: opts.timeoutMs ?? 120_000, maxWait: 10_000 }
  );
}

/**
 * Record a run that was refused, so the journal shows what was attempted.
 * No snapshot is taken: nothing was written, so there is nothing to undo.
 */
export async function logRejectedImport(
  prisma: PrismaClient,
  result: ValidationResult,
  opts: { fileName: string; attemptedBy?: string }
): Promise<string> {
  const log = await prisma.importLog.create({
    data: {
      kind: result.kind.toUpperCase() as never,
      fileName: opts.fileName,
      status: "REJECTED",
      finishedAt: new Date(),
      createdBy: opts.attemptedBy ?? null,
      rowsTotal: result.rowsTotal,
      rowsAccepted: 0,
      rowsRejected: result.rowsRejected,
      ...(result.issues.length > 0 ? { errors: result.issues as never } : {}),
      ...(result.anomalies ? { anomalies: result.anomalies as never } : {}),
    },
    select: { id: true },
  });
  return log.id;
}
