/**
 * Copy the manufacturer's product photography into our own storage (E1).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THIS SCRIPT REFUSES TO RUN BY DEFAULT, AND THAT IS THE POINT.
 *
 * The roadmap (§2.1) records an unanswered legal question: Саніка is not an
 * official Geberit dealer, and whether it may reproduce the manufacturer's
 * photography has not been established in writing. The roadmap says the
 * pipeline is built early and the mass mirroring runs only after that answer —
 * so the gate is code, not a note somebody may not read.
 *
 * Both are required:
 *   MEDIA_MIRROR_LEGAL_CLEARANCE=granted   (set deliberately, in the environment)
 *   --confirm                              (typed at the moment of running)
 *
 *   npm run mirror:media -- --dry-run            # always allowed; changes nothing
 *   npm run mirror:media -- --limit 20 --confirm # the first twenty, to check by hand
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { prisma } from "@/lib/db";
import { mediaStorage } from "@/lib/media/storage";
import { processImage } from "@/lib/media/derivatives";
import { fetchPublicSource } from "@/lib/media/fetch-source";

const CLEARANCE = "granted";

function refuse(reason: string): never {
  console.error(`\n${reason}\n`);
  console.error("The legal question in roadmap §2.1 gates this step:");
  console.error("  MEDIA_MIRROR_LEGAL_CLEARANCE=granted   and   --confirm\n");
  console.error("`--dry-run` is always available and changes nothing.\n");
  process.exitCode = 1;
  throw new Error(reason);
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const confirmed = args.includes("--confirm");
  const limitAt = args.indexOf("--limit");
  const limit = limitAt >= 0 ? Number.parseInt(args[limitAt + 1] ?? "", 10) : undefined;

  const pending = await prisma.media.findMany({
    where: { type: { in: ["PHOTO", "SCHEME"] }, mirroredAt: null },
    orderBy: [{ productId: "asc" }, { sortOrder: "asc" }],
    ...(limit && Number.isFinite(limit) ? { take: limit } : {}),
    select: { id: true, url: true, product: { select: { article: true } } },
  });
  console.log(`Media not yet mirrored: ${pending.length}${limit ? ` (limited to ${limit})` : ""}`);

  if (dryRun) {
    for (const m of pending.slice(0, 20)) console.log(`  ${m.product.article}  ${m.url}`);
    if (pending.length > 20) console.log(`  …and ${pending.length - 20} more`);
    console.log("\n--dry-run: nothing was fetched, processed or stored.");
    return;
  }

  if (process.env.MEDIA_MIRROR_LEGAL_CLEARANCE !== CLEARANCE) {
    refuse('Refusing to mirror: MEDIA_MIRROR_LEGAL_CLEARANCE is not set to "granted".');
  }
  if (!confirmed) refuse("Refusing to mirror: --confirm was not given.");

  const storage = mediaStorage();
  let done = 0;
  let failed = 0;
  for (const row of pending) {
    try {
      // From the public internet only, size- and time-limited: the address
      // came from an import file any editor can upload (threat assessment).
      const source = await fetchPublicSource(row.url);
      const processed = await processImage(row.url, source.body, source.contentType);

      await storage.put(processed.originalKey, processed.originalBody, processed.originalContentType);
      for (const d of processed.derivatives) await storage.put(d.key, d.body, d.contentType);

      // Written last: a row is marked mirrored only once every file it promises
      // is in storage, so a crash halfway leaves work to redo rather than a
      // srcset pointing at objects that were never uploaded.
      await prisma.media.update({
        where: { id: row.id },
        data: {
          storageKey: processed.originalKey,
          mirroredAt: new Date(),
          width: processed.width,
          height: processed.height,
          variants: processed.derivatives.map((d) => d.width),
        },
      });
      done++;
      console.log(`  ✓ ${row.product.article}  ${processed.derivatives.length} derivative(s)`);
    } catch (error) {
      failed++;
      console.error(`  ✗ ${row.product.article}  ${row.url}: ${error instanceof Error ? error.message : error}`);
    }
  }
  console.log(`\nMirrored: ${done}   Failed: ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    if (process.exitCode !== 1) {
      console.error(error);
      process.exitCode = 1;
    }
  })
  .finally(() => prisma.$disconnect());
