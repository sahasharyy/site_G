"use server";

/**
 * Admin mutations (D2), as Server Actions.
 *
 * Every one of these begins by asking who is calling. The proxy has already
 * refused anonymous requests — that is what makes the panel private — but
 * authentication is not authorisation: an EDITOR may edit the catalogue and
 * must not be able to change the exchange rate that reprices it, and a Server
 * Action is a public endpoint like any other. Next's own documentation is
 * explicit about verifying inside each action, and it costs a line.
 */

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { getAdminSession } from "@/lib/admin-guard";
import { getEurRate, parseRate, rateChangeNeedsConfirmation, setEurRate } from "@/lib/settings";
import { clearPriceOverride } from "@/lib/import";
import { erasePersonalData, isExpired, recordAccess } from "./personal-data";
import { clientIp } from "@/lib/rate-limit";
import type { AdminRole } from "@/lib/admin-auth";
import { Prisma } from "@/generated/prisma/client";
import { indexProducts, reindexAll, searchClient } from "@/lib/search";
import { publishHidden } from "./bulk-publish";

class NotAllowed extends Error {}

/** The caller, or a refusal. `role` narrows it further where it matters. */
async function require(role?: AdminRole): Promise<{ uid: number; role: AdminRole; who: string }> {
  const session = await getAdminSession();
  if (!session) throw new NotAllowed("not signed in");
  if (role && session.role !== role) throw new NotAllowed(`requires ${role}`);
  const user = await prisma.adminUser.findUnique({
    where: { id: session.uid },
    select: { username: true },
  });
  return { uid: session.uid, role: session.role, who: user?.username ?? `#${session.uid}` };
}

/**
 * Bring one position's search document in line with the database: updated
 * if it is published, removed if not. False if the search service could not
 * be reached — the database change stands, and the page says the listing
 * will catch up at the next reindex.
 */
async function syncSearchDocument(productId: string): Promise<boolean> {
  try {
    await indexProducts(prisma, searchClient(), [productId]);
    return true;
  } catch (error) {
    console.error("[admin] search index not updated:", error instanceof Error ? error.message : error);
    return false;
  }
}

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

// ── The exchange rate ────────────────────────────────────────────────────────

/**
 * Change the EUR rate.
 *
 * OWNER only. The rate silently reprices all 4 000 positions on the storefront,
 * which is the single most consequential number in the system and not something
 * an editor should be able to change while tidying descriptions.
 */
export async function setRateAction(form: FormData): Promise<void> {
  const { who } = await require("OWNER");
  const next = parseRate(str(form, "rate"));
  if (!next) redirect("/admin/settings?error=rate");

  // A large move is saved only when the same value comes back confirmed. The
  // confirmation names the value, so agreeing to one number cannot be replayed
  // to save another.
  let current: Prisma.Decimal | null = null;
  try {
    current = await getEurRate(prisma);
  } catch {
    current = null;
  }
  const confirmed = str(form, "confirm") === next.toString();
  if (rateChangeNeedsConfirmation(current, next) && !confirmed) {
    redirect(`/admin/settings?confirm=${encodeURIComponent(next.toString())}`);
  }

  try {
    await setEurRate(prisma, next.toString(), who);
  } catch {
    redirect("/admin/settings?error=rate");
  }

  // Prices are rendered from this on every storefront page, and those pages are
  // force-dynamic, so nothing is cached — but say so explicitly rather than
  // relying on it staying that way.
  revalidatePath("/", "layout");
  redirect("/admin/settings?saved=1");
}

// ── Stock ────────────────────────────────────────────────────────────────────

/**
 * Correct a stock figure by hand.
 *
 * Stock arrives from the feed, so a manual correction is a statement that the
 * feed is wrong right now — someone counted the shelf. The next import
 * overwrites it, which is correct: the accounting system is the authority and
 * this is a stopgap between exports, not a second source of truth.
 */
export async function setStockAction(form: FormData): Promise<void> {
  await require();
  const article = str(form, "article");
  const warehouse = str(form, "warehouse") === "TRANSIT" ? "TRANSIT" : "KYIV";
  const qty = Math.max(0, Number.parseInt(str(form, "qty"), 10) || 0);

  const product = await prisma.product.findUnique({ where: { article }, select: { id: true } });
  if (!product) redirect("/admin/catalog?error=unknown_article");

  await prisma.stock.upsert({
    where: { productId_warehouse: { productId: product.id, warehouse } },
    create: { productId: product.id, warehouse, qty },
    update: { qty },
  });

  // Listings show availability from the search index, not the database.
  const indexed = await syncSearchDocument(product!.id);
  redirect(`/admin/catalog/${encodeURIComponent(article)}?saved=stock${indexed ? "" : "&index=stale"}`);
}

// ── Publication ──────────────────────────────────────────────────────────────

/**
 * Publish or unpublish a position.
 *
 * Manual data: the import may clear this flag when an article leaves the feed,
 * and may never set it. A position stays unpublished until a person has looked
 * at it.
 */
export async function setPublishedAction(form: FormData): Promise<void> {
  await require();
  const article = str(form, "article");
  const published = str(form, "published") === "1";

  await prisma.product.updateMany({ where: { article }, data: { isPublished: published } });

  // The catalogue and the search read the index: without this an unpublished
  // position stayed in both, its link leading to a 404 (QA, second round).
  const product = await prisma.product.findUnique({ where: { article }, select: { id: true } });
  const indexed = product ? await syncSearchDocument(product.id) : true;
  redirect(`/admin/catalog/${encodeURIComponent(article)}?saved=published${indexed ? "" : "&index=stale"}`);
}

/**
 * Publish every hidden position that is fit to be shown — all of them, or
 * those matching the search the owner was looking at.
 *
 * Owner only: one click changes the whole storefront and there is no button
 * that takes it back. The count comes back from the confirmation screen, so
 * agreeing to 40 positions cannot publish 4000.
 */
export async function publishHiddenAction(form: FormData): Promise<void> {
  const { who } = await require("OWNER");
  const q = str(form, "q");
  const count = Number(str(form, "count"));
  const query = q ? `&q=${encodeURIComponent(q)}` : "";

  if (!Number.isInteger(count) || count <= 0) redirect(`/admin/catalog?bulk=confirm${query}`);
  if (!(await publishHidden(prisma, q, count))) redirect(`/admin/catalog?bulk=changed${query}`);
  console.info(`[admin] ${who} published ${count} positions at once`);

  // Everything customers browse comes from the index, so it is rebuilt aside
  // and swapped in, as after an import.
  let indexed = true;
  try {
    await reindexAll(prisma, searchClient());
  } catch (error) {
    indexed = false;
    console.error("[admin] published, but the search index was not rebuilt:", error);
  }
  redirect(`/admin/catalog?published=${count}${query}${indexed ? "" : "&index=stale"}`);
}

// ── Descriptions and SEO, in three languages ─────────────────────────────────

/**
 * Editorial text for one position in one locale.
 *
 * Written to `Content`, which the import has no column to touch — the
 * separation is structural, so an import physically cannot overwrite what
 * someone wrote here.
 */
export async function saveContentAction(form: FormData): Promise<void> {
  await require();
  const article = str(form, "article");
  const locale = str(form, "locale");
  if (!["uk", "en", "ru"].includes(locale)) redirect("/admin/catalog?error=bad_locale");

  const product = await prisma.product.findUnique({ where: { article }, select: { id: true } });
  if (!product) redirect("/admin/catalog?error=unknown_article");

  const { who } = await require();
  const data = {
    description: str(form, "description") || null,
    metaTitle: str(form, "metaTitle") || null,
    metaDescription: str(form, "metaDescription") || null,
    updatedBy: who,
  };

  await prisma.content.upsert({
    where: { productId_locale: { productId: product.id, locale: locale as "uk" | "en" | "ru" } },
    create: { productId: product.id, locale: locale as "uk" | "en" | "ru", ...data },
    update: data,
  });

  // The name in en/ru is a translation, not content: it has its own table
  // because the import writes it too.
  const name = str(form, "name");
  if (locale !== "uk") {
    if (name) {
      await prisma.translation.upsert({
        where: {
          entityType_entityId_locale_field: {
            entityType: "PRODUCT",
            entityId: product.id,
            locale: locale as "en" | "ru",
            field: "name",
          },
        },
        create: {
          entityType: "PRODUCT",
          entityId: product.id,
          locale: locale as "en" | "ru",
          field: "name",
          value: name,
        },
        update: { value: name },
      });
    } else {
      // Clearing a translation restores the Ukrainian fallback rather than
      // storing an empty string, which would render as a blank page.
      await prisma.translation
        .deleteMany({
          where: { entityType: "PRODUCT", entityId: product.id, locale: locale as "en" | "ru", field: "name" },
        })
        .catch(() => {});
    }
  }

  redirect(`/admin/catalog/${encodeURIComponent(article)}?locale=${locale}&saved=content`);
}

// ── Requests ─────────────────────────────────────────────────────────────────

const REQUEST_STATUSES = ["NEW", "IN_PROGRESS", "INVOICED", "CLOSED", "CANCELLED"] as const;

export async function setRequestStatusAction(form: FormData): Promise<void> {
  const { who } = await require();
  const id = str(form, "id");
  const status = str(form, "status");
  if (!(REQUEST_STATUSES as readonly string[]).includes(status)) {
    redirect("/admin/requests?error=bad_status");
  }

  const request = await prisma.orderRequest.findUnique({
    where: { id },
    select: { no: true, createdAt: true },
  });
  if (!request) redirect("/admin/requests?error=not_found");

  // Past its retention window a request is gone as far as the panel is
  // concerned. The detail page answers 404, but a Server Action is a public
  // endpoint of its own — hiding the form is not the same as refusing the
  // request, and acting on one here would also journal an access to something
  // meant to be out of reach.
  if (isExpired(request!.createdAt)) redirect("/admin/requests?error=not_found");

  await prisma.orderRequest.update({
    where: { id },
    data: { status: status as (typeof REQUEST_STATUSES)[number] },
  });

  // Journalled: touching a request is access to it, whatever was touched.
  await recordAccess(prisma, {
    requestId: id,
    requestNo: request!.no,
    actor: who,
    action: "STATUS_CHANGE",
    ip: clientIp(await headers()),
  });

  redirect(`/admin/requests/${id}?saved=status`);
}

/**
 * Erase one request's personal data on the customer's request (D3).
 *
 * OWNER only, and irreversible. The contact and invoicing fields go; the
 * number, date, status and lines stay, because they identify a transaction
 * rather than a person.
 */
export async function erasePersonalDataAction(form: FormData): Promise<void> {
  const { who } = await require("OWNER");
  const id = str(form, "id");

  const ok = await erasePersonalData(prisma, id, {
    actor: who,
    action: "ERASE",
    ip: clientIp(await headers()),
  });
  if (!ok) redirect("/admin/requests?error=not_found");

  redirect(`/admin/requests/${id}?saved=erased`);
}

// ── Price overrides ──────────────────────────────────────────────────────────

/**
 * Remove a price override, returning the position to its catalogue price.
 *
 * OWNER only, for the same reason as the rate: this changes what a customer is
 * quoted.
 */
export async function clearOverrideAction(form: FormData): Promise<void> {
  await require("OWNER");
  const article = str(form, "article");
  await clearPriceOverride(prisma, article);
  redirect("/admin/prices?saved=cleared");
}

// ── Bookkeeping ──────────────────────────────────────────────────────────────

/** Who is acting, for the import journal. Also proves the caller is allowed. */
export async function currentActor(): Promise<string> {
  const { who } = await require();
  return who;
}

export async function requestIp(): Promise<string | null> {
  return (await headers()).get("x-forwarded-for");
}

export { NotAllowed };
export type { Prisma };
