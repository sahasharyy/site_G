/**
 * What a page tells the advertising platforms, described once and in our own
 * terms. `public/marketing.js` translates it for Google and for Meta.
 *
 * A page **describes** its event as data in its HTML; it does not run code.
 * CLAUDE.md keeps the catalogue, the product page and the categories free of
 * client components, and measuring them is no reason to change that.
 *
 * Nothing here is personal: articles, quantities, prices, a search phrase and
 * the request's random number. Never a name, a phone or an address.
 */

import { cookies } from "next/headers";
import { pickTranslation, type Locale } from "@/lib/locale";
import type { ProductDocument } from "@/lib/search";
import { marketingConfig } from "./config";

/** The visitor's answer to the consent banner. Written by marketing.js. */
export const CONSENT_COOKIE = "cookie_consent";
/** An event that happened in a Server Action, waiting for the next page. */
export const EVENT_COOKIE = "mkt_event";

export interface EventItem {
  /** The manufacturer's article, verbatim — the same `id` the feeds use. */
  id: string;
  name?: string;
  category?: string;
  /** Hryvnia, VAT included. */
  price?: number;
  qty?: number;
}

export interface PageEvent {
  /**
   * The page's own path. After a client-side navigation the address changes a
   * moment before the page does; the script waits until the two agree, or it
   * would report the previous product under the next one's address.
   */
  path: string;
  name: "view_item" | "view_item_list" | "view_search_results" | "view_cart" | "begin_checkout";
  items: EventItem[];
  value?: number;
  term?: string;
}

export interface ActionEvent {
  name: "add_to_cart" | "generate_lead";
  items: EventItem[];
  value: number;
  /** The request number: lets the platforms drop a conversion counted twice. */
  id?: string;
}

/** Hryvnia as the platforms take it: a number with at most two decimals. */
export const uah = (value: number | string): number => Math.round(Number(value) * 100) / 100;

export const cartItems = (
  lines: { article: string; name: string; qty: number; unitUah: string }[]
): EventItem[] => lines.map((l) => ({ id: l.article, name: l.name, price: uah(l.unitUah), qty: l.qty }));

/** A listing: the catalogue, a category, or — with a phrase — search results. */
export function listingEvent(
  path: string,
  hits: ProductDocument[],
  rate: number,
  locale: Locale,
  term?: string
): PageEvent {
  return {
    path,
    name: term ? "view_search_results" : "view_item_list",
    ...(term ? { term } : {}),
    items: hits.map((h) => ({
      id: h.article,
      name: pickTranslation({ uk: h.name_uk, en: h.name_en, ru: h.name_ru }, locale),
      ...(h.collection ? { category: h.collection } : {}),
      price: uah(h.priceEur * (h.rateOverride ?? rate)),
    })),
  };
}

/**
 * The cookie's value. Names are left out: with fifty lines they would pass a
 * browser's 4 KB limit, and a cookie over the limit is dropped whole.
 */
export function encodeActionEvent(event: ActionEvent): string {
  return JSON.stringify({
    n: event.name,
    v: uah(event.value),
    ...(event.id ? { t: event.id } : {}),
    i: event.items.map((i) => [i.id, i.qty ?? 1, i.price ?? 0]),
  });
}

/**
 * Leave an event for the page the action redirects to. Only for a visitor who
 * agreed, and only when a platform is configured; and it never throws — a cart
 * that fails because an advertisement could not be measured would be absurd.
 */
export async function leaveActionEvent(make: () => Promise<ActionEvent | null> | ActionEvent | null): Promise<void> {
  try {
    if (!marketingConfig()) return;
    const jar = await cookies();
    if (jar.get(CONSENT_COOKIE)?.value !== "granted") return;
    const event = await make();
    if (!event || event.items.length === 0) return;
    jar.set(EVENT_COOKIE, encodeActionEvent(event), {
      // Read — and deleted — by the script, so not httpOnly.
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60,
    });
  } catch (error) {
    console.error("[marketing] event not recorded:", error);
  }
}
