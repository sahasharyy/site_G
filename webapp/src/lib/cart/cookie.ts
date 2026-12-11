/**
 * The cart, kept in a cookie (C5).
 *
 * A cart is a handful of article/quantity pairs. Keeping it in a cookie rather
 * than in a database table means there is no session row to create, expire or
 * clean up, and no anonymous-visitor record to keep under the personal-data
 * rules — the browser holds it, and it disappears when the browser lets it go.
 *
 * The cookie stores **articles**, not database ids. An article is the thing the
 * manufacturer prints and the thing the customer quotes down the phone; it also
 * survives a reimport that changes surrogate ids. Prices are deliberately *not*
 * stored: they are read fresh on every render, so a cart left open across a
 * rate change shows today's figure rather than a stale one.
 *
 * Everything here is server-side. The cart is rendered on the server like the
 * rest of the storefront, so no cart state reaches the browser as JavaScript.
 */

import { cookies } from "next/headers";

export const CART_COOKIE = "cart";

/**
 * A cart is a request, not an order, and a request a manager retypes into 1C.
 * The cap guards against a cookie growing past what a browser will carry
 * (4 KB); it is not a commercial rule.
 */
export const MAX_LINES = 50;
export const MAX_QTY = 999;

export interface CartLine {
  article: string;
  qty: number;
}

/**
 * Serialised as `article:qty` pairs separated by `|`.
 *
 * A hand-rolled format rather than JSON because an article never contains `:`
 * or `|` (the contract's articles are digits, dots and letters), the result is
 * about a third the size, and a cookie that fails to parse should degrade to an
 * empty cart rather than throw on every page.
 */
export function serialise(lines: CartLine[]): string {
  return lines.map((l) => `${l.article}:${l.qty}`).join("|");
}

export function parse(raw: string | undefined): CartLine[] {
  if (!raw) return [];
  const lines: CartLine[] = [];
  for (const part of raw.split("|")) {
    if (!part) continue;
    const at = part.lastIndexOf(":");
    if (at < 1) continue;
    const article = part.slice(0, at);
    const qty = Number.parseInt(part.slice(at + 1), 10);
    // A malformed pair is dropped, not fatal: a corrupt cookie must not be able
    // to take every page down with it.
    if (!Number.isFinite(qty) || qty < 1) continue;
    if (lines.some((l) => l.article === article)) continue;
    lines.push({ article, qty: Math.min(qty, MAX_QTY) });
  }
  return lines.slice(0, MAX_LINES);
}

/** Add to an existing cart, merging quantities for an article already in it. */
export function withAdded(lines: CartLine[], article: string, qty: number): CartLine[] {
  const clean = Math.max(1, Math.min(Math.trunc(qty) || 1, MAX_QTY));
  const existing = lines.find((l) => l.article === article);
  if (existing) {
    return lines.map((l) =>
      l.article === article ? { ...l, qty: Math.min(l.qty + clean, MAX_QTY) } : l
    );
  }
  if (lines.length >= MAX_LINES) return lines;
  return [...lines, { article, qty: clean }];
}

/** Set a line's quantity; a quantity of zero or less removes the line. */
export function withQuantity(lines: CartLine[], article: string, qty: number): CartLine[] {
  const clean = Math.trunc(qty);
  if (!Number.isFinite(clean) || clean < 1) return lines.filter((l) => l.article !== article);
  return lines.map((l) => (l.article === article ? { ...l, qty: Math.min(clean, MAX_QTY) } : l));
}

export function withRemoved(lines: CartLine[], article: string): CartLine[] {
  return lines.filter((l) => l.article !== article);
}

export function totalQuantity(lines: CartLine[]): number {
  return lines.reduce((n, l) => n + l.qty, 0);
}

// ── Reading and writing the actual cookie ────────────────────────────────────

export async function readCart(): Promise<CartLine[]> {
  const store = await cookies();
  return parse(store.get(CART_COOKIE)?.value);
}

export async function writeCart(lines: CartLine[]): Promise<void> {
  const store = await cookies();
  if (lines.length === 0) {
    store.delete(CART_COOKIE);
    return;
  }
  store.set(CART_COOKIE, serialise(lines), {
    // httpOnly: nothing in the browser needs to read the cart — it is rendered
    // on the server — and a cart scripts cannot touch is one less thing an
    // injected script could rewrite before a customer submits a request.
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}
