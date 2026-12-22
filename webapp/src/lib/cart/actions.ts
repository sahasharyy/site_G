"use server";

/**
 * Cart mutations, as Server Actions (C5).
 *
 * `"use server"` is not `"use client"` — this file runs on the server and ships
 * nothing to the browser. It is the mechanism that lets the cart controls be
 * plain HTML forms: React renders a `<form>` whose action posts back here, so
 * the buttons work with JavaScript switched off exactly as the catalogue's
 * links do. The JS-off suite exercises this path rather than trusting it.
 *
 * Each action redirects when it is done, which turns the POST into a GET
 * (303) — so a customer who presses reload after changing a quantity does not
 * re-submit it.
 */

import { redirect } from "next/navigation";
import { readCart, writeCart, withAdded, withQuantity, withRemoved } from "./cookie";
import { resolveCart } from "./lines";
import { cartItems, leaveActionEvent } from "@/lib/marketing/events";
import { localePath, isLocale, DEFAULT_LOCALE, type Locale } from "@/lib/locale";

function localeOf(form: FormData): Locale {
  const raw = form.get("locale");
  return typeof raw === "string" && isLocale(raw) ? raw : DEFAULT_LOCALE;
}

function qtyOf(form: FormData, fallback: number): number {
  const raw = form.get("qty");
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

export async function addToCartAction(form: FormData): Promise<void> {
  const article = String(form.get("article") ?? "").trim();
  const locale = localeOf(form);
  if (article) {
    const qty = qtyOf(form, 1);
    await writeCart(withAdded(await readCart(), article, qty));
    // Priced from the catalogue, not from the form; an article that is not
    // published resolves to nothing and is not reported.
    await leaveActionEvent(async () => {
      const added = await resolveCart(withAdded([], article, qty), locale);
      return { name: "add_to_cart", items: cartItems(added.lines), value: Number(added.totalUah) };
    });
  }

  // Back where the customer was, so adding from a listing does not throw away
  // their place in it. `next` is a path from our own form, and is checked to be
  // one: an absolute URL here would make the cart button an open redirect.
  const next = String(form.get("next") ?? "");
  redirect(safeInternalPath(next) ?? localePath(locale, "cart"));
}

export async function setQuantityAction(form: FormData): Promise<void> {
  const article = String(form.get("article") ?? "").trim();
  const locale = localeOf(form);
  if (article) {
    await writeCart(withQuantity(await readCart(), article, qtyOf(form, 1)));
  }
  redirect(localePath(locale, "cart"));
}

export async function removeFromCartAction(form: FormData): Promise<void> {
  const article = String(form.get("article") ?? "").trim();
  const locale = localeOf(form);
  if (article) {
    await writeCart(withRemoved(await readCart(), article));
  }
  redirect(localePath(locale, "cart"));
}

/**
 * Accept only a path on this site.
 *
 * `//evil.example` is a protocol-relative URL that browsers follow off-site, so
 * a leading `/` alone is not enough of a check.
 */
function safeInternalPath(value: string): string | null {
  if (!value.startsWith("/")) return null;
  if (value.startsWith("//")) return null;
  if (value.includes("\\")) return null;
  return value;
}
