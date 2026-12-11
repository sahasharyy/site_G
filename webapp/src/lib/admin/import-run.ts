/**
 * Running an import from the admin panel (D2).
 *
 * The contract's shape is preview → confirm → apply, with a journal at every
 * step and a rollback afterwards. Two decisions make that work here:
 *
 * **The uploaded file is staged on disk, not carried through the browser.** A
 * `products` export is 4 000 rows; round-tripping it through a hidden form
 * field would be absurd, and holding it in server memory would lose it on the
 * next deploy. It is written to `var/imports/<id>.csv`, previewed from there,
 * and read again on confirmation.
 *
 * **Confirming re-validates rather than trusting the preview.** Validation is
 * deterministic, so re-running it costs little and closes the gap where the
 * catalogue changed between the two steps — the preview a person approved is
 * then provably the file that gets applied, not one that merely had the same
 * name.
 */

import { mkdir, writeFile, readFile, readdir, stat, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  validateImport,
  type ImportKind,
  type ValidationContext,
  type ValidationResult,
  type CatalogueBaseline,
} from "@/lib/import";

export const STAGING_DIR = process.env.IMPORT_STAGING_DIR ?? "var/imports";

/**
 * Absolute, and resolved once. A relative path built at call time makes the
 * bundler's static tracing give up and include the entire project in the
 * standalone output the Dockerfile ships. The path is runtime-configurable by
 * design, hence the documented opt-out.
 */
function stagingRoot(): string {
  return resolve(/*turbopackIgnore: true*/ process.cwd(), STAGING_DIR);
}

/** Staged files older than this are swept: an abandoned preview is not data. */
const STAGE_TTL_MS = 24 * 60 * 60 * 1000;

export const IMPORT_KINDS: readonly ImportKind[] = [
  "products",
  "categories",
  "attributes",
  "media",
  "translations",
  "price_overrides",
];

export function isImportKind(value: string): value is ImportKind {
  return (IMPORT_KINDS as readonly string[]).includes(value);
}

/**
 * The catalogue as it stands, for Level 3 to compare the file against.
 *
 * Built fresh for every run. Caching it would mean judging a file against a
 * catalogue that has since changed, which is exactly the comparison Level 3
 * exists to make correctly.
 */
export async function buildValidationContext(
  prisma: PrismaClient,
  kind: ImportKind
): Promise<ValidationContext> {
  const products = await prisma.product.findMany({
    select: {
      article: true,
      nameUk: true,
      priceEur: true,
      lifecycle: true,
      // Level 3 watches for a feed that empties the shelves, so the baseline
      // needs to know what was in stock before it.
      stock: { select: { qty: true } },
    },
  });

  const knownArticles = products.map((p) => p.article);

  const currentPrices = new Map(
    products.map((p) => [p.article, { priceEur: Number(p.priceEur), nameUk: p.nameUk }])
  );

  // No baseline on an empty catalogue: "it grew by ∞ %" is not an anomaly
  // anyone can act on, and the first import is meant to be large.
  const baseline: CatalogueBaseline | undefined =
    products.length === 0
      ? undefined
      : {
          positions: products.map((p) => ({
            article: p.article,
            priceEur: Number(p.priceEur),
            // The feed spells lifecycle in lower case and the database in upper;
            // comparing them without this makes every import look as though every
            // position changed lifecycle.
            lifecycle: p.lifecycle.toLowerCase(),
            inStock: p.stock.some((s) => s.qty > 0),
          })),
        };

  return {
    knownArticles,
    currentPrices: kind === "price_overrides" ? currentPrices : undefined,
    baseline,
  };
}

export interface StagedFile {
  id: string;
  kind: ImportKind;
  fileName: string;
  path: string;
}

function stagedPath(id: string): string {
  // The id is generated here and never comes from a user, but a path is a path:
  // anything that is not a plain UUID is refused rather than joined.
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("bad staging id");
  // turbopackIgnore: otherwise the tracer reads `<something>/${id}.csv` as
  // every .csv in the project and bundles the test fixtures.
  return join(/*turbopackIgnore: true*/ stagingRoot(), `${id}.csv`);
}

/** Write an uploaded file to the staging area and return its handle. */
export async function stageUpload(
  kind: ImportKind,
  fileName: string,
  bytes: Buffer
): Promise<StagedFile> {
  await mkdir(stagingRoot(), { recursive: true });
  const id = randomUUID();
  const path = stagedPath(id);
  await writeFile(path, bytes);
  // The name and kind travel alongside, so a confirmation cannot silently
  // change which file kind is being applied.
  await writeFile(`${path}.meta.json`, JSON.stringify({ kind, fileName }), "utf8");
  return { id, kind, fileName, path };
}

export async function readStaged(id: string): Promise<{ meta: StagedFile; bytes: Buffer } | null> {
  try {
    const path = stagedPath(id);
    const [bytes, metaRaw] = await Promise.all([
      readFile(/*turbopackIgnore: true*/ path),
      readFile(/*turbopackIgnore: true*/ `${path}.meta.json`, "utf8"),
    ]);
    const meta = JSON.parse(metaRaw) as { kind: string; fileName: string };
    if (!isImportKind(meta.kind)) return null;
    return { meta: { id, kind: meta.kind, fileName: meta.fileName, path }, bytes };
  } catch {
    return null;
  }
}

export async function discardStaged(id: string): Promise<void> {
  const path = stagedPath(id);
  await unlink(path).catch(() => {});
  await unlink(`${path}.meta.json`).catch(() => {});
}

/** Remove abandoned previews. Called opportunistically when the page is opened. */
export async function sweepStaging(now = Date.now()): Promise<number> {
  let removed = 0;
  try {
    const root = stagingRoot();
    for (const name of await readdir(/*turbopackIgnore: true*/ root)) {
      const path = join(root, name);
      const info = await stat(/*turbopackIgnore: true*/ path).catch(() => null);
      if (info && now - info.mtimeMs > STAGE_TTL_MS) {
        await unlink(path).catch(() => {});
        removed++;
      }
    }
  } catch {
    // No staging directory yet: nothing to sweep.
  }
  return removed;
}

/** Validate a staged file against the catalogue as it stands right now. */
export async function validateStaged(
  prisma: PrismaClient,
  staged: { meta: StagedFile; bytes: Buffer }
): Promise<ValidationResult> {
  const ctx = await buildValidationContext(prisma, staged.meta.kind);
  return validateImport(staged.meta.kind, staged.bytes, ctx);
}
