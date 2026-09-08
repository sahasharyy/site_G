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
import { getAdminSession } from "@/lib/admin-guard";
import { applyImport, applyPriceOverrides, logRejectedImport, restoreSnapshot } from "@/lib/import";
import { searchSnapshotter } from "@/lib/admin/search-snapshot";
import {
  discardStaged,
  isImportKind,
  readStaged,
  stageUpload,
  sweepStaging,
  validateStaged,
} from "./import-run";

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

/** Upload a file and go to its preview. Nothing is written to the catalogue. */
export async function uploadImportAction(form: FormData): Promise<void> {
  await actor();

  const kind = String(form.get("kind") ?? "");
  if (!isImportKind(kind)) redirect("/admin/imports?error=kind");

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/admin/imports?error=file");

  // Abandoned previews are swept when a new one is made, rather than while a
  // page renders: a GET should not be doing filesystem housekeeping.
  await sweepStaging();

  const bytes = Buffer.from(await (file as File).arrayBuffer());
  const staged = await stageUpload(kind, (file as File).name || `${kind}.csv`, bytes);

  redirect(`/admin/imports/${staged.id}`);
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
        // A 4 000-row catalogue does not fit in Prisma's five-second default.
        timeoutMs: 120_000,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    redirect(`/admin/imports?error=apply&message=${encodeURIComponent(message.slice(0, 200))}`);
  }

  await discardStaged(id);
  redirect("/admin/imports?saved=applied");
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
