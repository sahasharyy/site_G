"use server";

/**
 * Running, confirming and undoing an import from the panel (D2).
 *
 * The three things the brief asks to be checkable happen here:
 * a corrupt file is journalled and changes nothing; a run that needs a human
 * waits for one; and a rollback puts the previous state back in one action.
 */

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getAdminSession, isOwner } from "@/lib/admin-guard";
import { applyImport, applyPriceOverrides, logRejectedImport, restoreSnapshot } from "@/lib/import";
import { searchSnapshotter } from "@/lib/admin/search-snapshot";
import { discardStaged, readStaged, validateStaged } from "./import-run";

/**
 * Rebuild the search index from the catalogue just written.
 *
 * The listing, the category pages and search are served from the index, so an
 * applied import that left it alone left them quoting the old prices, stock
 * and positions — and listing positions the import had unpublished, whose
 * pages then answered 404 — until someone rebuilt it by hand (load test of the
 * deployment kit: 4 000 prices raised, the catalogue still showed the old
 * ones). Built aside and swapped in, so the storefront never sees a half-built
 * index; about 2.5 s for 4 000 positions.
 *
 * The catalogue is the system of record: if search is unreachable the import
 * still stands, and the panel says the index must be rebuilt.
 */
async function refreshSearch(): Promise<boolean> {
  try {
    const { searchClient } = await import("@/lib/search/client");
    const { reindexAll } = await import("@/lib/search/sync");
    await reindexAll(prisma, searchClient());
    return true;
  } catch (error) {
    console.error("[import] applied, but the search index was not rebuilt:", error);
    return false;
  }
}

async function actor(role?: "OWNER"): Promise<string> {
  const session = await getAdminSession();
  if (!session) throw new Error("not signed in");
  if (role && session.role !== role) throw new Error(`requires ${role}`);
  const user = await prisma.adminUser.findUnique({
    where: { id: session.uid },
    select: { username: true },
  });
  return user?.username ?? `#${session.uid}`;
}


/**
 * Apply a staged file.
 *
 * A rejected file is journalled and **nothing is written** — that is the whole
 * point of the gateway, and it is checked rather than asserted. The file is
 * re-validated here rather than trusting what the preview said, so what is
 * applied is provably what was approved.
 */
export async function confirmImportAction(form: FormData): Promise<void> {
  const who = await actor();
  const id = String(form.get("id") ?? "");

  const staged = await readStaged(id);
  if (!staged) redirect("/admin/imports?error=expired");

  const result = await validateStaged(prisma, staged!);

  if (result.verdict === "rejected") {
    // Journalled, not silently dropped: the operator needs to see why, and the
    // run needs to exist in the history even though it changed nothing.
    await logRejectedImport(prisma, result, { fileName: staged!.meta.fileName, attemptedBy: who });
    await discardStaged(id);
    redirect("/admin/imports?error=rejected");
  }

  // Price overrides change what a customer is quoted, like the EUR rate and
  // clearing an override — owner-only, as those are (decided by the owner
  // after the security review: an editor could upload and preview, not apply).
  if (result.kind === "price_overrides" && !(await isOwner())) {
    redirect(`/admin/imports/${id}?error=owner_only`);
  }

  try {
    if (result.kind === "price_overrides") {
      // Price overrides have their own flow: the preview is mandatory and the
      // apply path refuses lines a human has not seen.
      await applyPriceOverrides(prisma, result, {
        fileName: staged!.meta.fileName,
        confirmedBy: who,
      });
    } else {
      await applyImport(prisma, result, {
        fileName: staged!.meta.fileName,
        confirmedBy: who,
        search: await searchSnapshotter(),
        // A 4 000-row catalogue does not fit in Prisma's five-second default,
        // and with the storefront under load a feed that changes every price
        // took 109 s on two cores (load test) — Prisma prepares each query on
        // the same thread that renders pages. Ten minutes covers the worst
        // case; storefront reads are not blocked by the transaction meanwhile.
        timeoutMs: 600_000,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    redirect(`/admin/imports?error=apply&message=${encodeURIComponent(message.slice(0, 200))}`);
  }

  await discardStaged(id);
  redirect((await refreshSearch()) ? "/admin/imports?saved=applied" : "/admin/imports?saved=applied&search=stale");
}

/** Throw away a preview without applying it. */
export async function discardImportAction(form: FormData): Promise<void> {
  await actor();
  await discardStaged(String(form.get("id") ?? ""));
  redirect("/admin/imports?saved=discarded");
}

/**
 * Undo an import — database and search index together, in one action.
 *
 * OWNER only: rolling back returns 4 000 positions to an earlier state, and is
 * not something to be able to do by misreading a button.
 */
export async function rollbackImportAction(form: FormData): Promise<void> {
  const who = await actor("OWNER");
  const snapshotId = String(form.get("snapshotId") ?? "");

  try {
    await restoreSnapshot(prisma, snapshotId, {
      restoredBy: who,
      search: await searchSnapshotter(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    redirect(`/admin/imports?error=rollback&message=${encodeURIComponent(message.slice(0, 200))}`);
  }

  redirect("/admin/imports?saved=rolledback");
}
