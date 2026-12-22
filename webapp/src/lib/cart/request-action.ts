"use server";

/**
 * Submitting the request form (C5).
 *
 * Order: rate limit, validate, write, mail, redirect. The rate limit comes
 * first so that a caller hammering the form does not get the database and the
 * mail API worked on their behalf before being told no.
 *
 * On failure this redirects back to the form with a flash cookie carrying the
 * errors and the entered values; on success it clears the cart and redirects to
 * a confirmation page. Both are redirects rather than rendered responses so
 * that a reload cannot re-submit the request — with JavaScript off, a POST
 * response left on screen is one refresh away from a duplicate.
 */

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { mailer } from "@/lib/mail";
import { clientIp, limitKey, requestFormLimiter } from "@/lib/rate-limit";
import { isLocale, localePath, DEFAULT_LOCALE, type Locale } from "@/lib/locale";
import { readCart, writeCart } from "./cookie";
import { FIELD_MAX, HONEYPOT_FIELD, validateRequest, type FieldErrors } from "./request-form";
import { submitRequest } from "./submit";
import { setFlash } from "./flash";
import { cartItems, leaveActionEvent } from "@/lib/marketing/events";

/** Echoed back into the form so a customer does not retype everything. */
const ECHOED = [
  "name",
  "phone",
  "email",
  "company",
  "edrpou",
  "ship",
  "city",
  "branch",
  "address",
  "comment",
] as const;

function echo(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ECHOED) {
    const v = form.get(key);
    // Capped at twice the field's limit: these wait in server memory for a
    // minute, and a hostile post can be far longer than any field allows.
    // Twice is room to hand back a too-long comment for shortening; more is
    // memory an anonymous caller could fill (security review — it was 8 000
    // characters a field, some 800 MB at the entry ceiling).
    const cap = 2 * ((FIELD_MAX as Record<string, number>)[key] ?? 100);
    if (typeof v === "string" && v !== "") out[key] = v.slice(0, cap);
  }
  return out;
}

export async function submitRequestAction(form: FormData): Promise<void> {
  const rawLocale = form.get("locale");
  const locale: Locale =
    typeof rawLocale === "string" && isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const formPath = localePath(locale, "request");

  // A bot filled the field no person sees: tell it "accepted", keep nothing.
  // No request number, so the confirmation page shows none.
  const trap = form.get(HONEYPOT_FIELD);
  if (typeof trap === "string" && trap !== "") redirect(localePath(locale, "request/sent"));

  // Counted per subscriber: an IPv6 caller per /64 (see limitKey).
  const ip = limitKey(clientIp(await headers()));
  if (!requestFormLimiter.check(ip).allowed) {
    await setFlash({ errors: { cart: "rate_limited" }, values: echo(form) });
    redirect(formPath);
  }

  const cart = await readCart();
  const validated = validateRequest(form, cart.length);
  if (!validated.ok || !validated.value) {
    await setFlash({ errors: validated.errors, values: echo(form) });
    redirect(formPath);
  }

  const outcome = await submitRequest(validated.value!, cart, {
    prisma,
    mailer: mailer(),
    locale,
  });

  if (!outcome.ok) {
    const errors: FieldErrors =
      outcome.error === "empty_cart" ? { cart: "empty" } : { cart: "write_failed" };
    await setFlash({ errors, values: echo(form) });
    redirect(formPath);
  }

  // The request is stored; the cart has done its job. Clearing it here rather
  // than on the confirmation page means a customer who never loads that page
  // still does not send the same lines twice.
  await writeCart([]);
  // For the platforms the visitor agreed to: articles, the total and the
  // request's number. Nothing from the form.
  await leaveActionEvent(() =>
    outcome.cart
      ? { name: "generate_lead", items: cartItems(outcome.cart.lines), value: Number(outcome.cart.totalUah), id: outcome.no }
      : null
  );
  redirect(`${localePath(locale, "request/sent")}?no=${encodeURIComponent(outcome.no!)}`);
}
