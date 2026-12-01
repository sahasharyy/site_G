/**
 * The two messages a request produces (C5).
 *
 * Plain text on purpose. The manager's copy is retyped into 1C, and text is
 * what copies cleanly into another window; an HTML template would look better
 * and be worse to work from. The customer's copy is a receipt for something
 * that is not yet an order, so it has to be unambiguous rather than pretty.
 *
 * Both carry the indicative-price notice. CLAUDE.md requires that text on the
 * product card and in the cart; a confirmation email that omitted it would be
 * the one document a customer keeps, quoting a price nobody is bound by.
 */

import { dictionary, type Locale } from "@/lib/locale";
import type { ResolvedCart } from "./lines";
import type { RequestInput } from "./request-form";

const SHIP_LABEL_UK: Record<string, string> = {
  NP: "Нова Пошта",
  COURIER: "Кур'єр",
  PICKUP: "Самовивіз",
};

function deliveryBlock(input: RequestInput): string {
  const method = SHIP_LABEL_UK[input.ship] ?? input.ship;
  const parts = [`Доставка: ${method}`];
  if (input.city) parts.push(`Місто: ${input.city}`);
  if (input.branch) parts.push(`Відділення: ${input.branch}`);
  if (input.address) parts.push(`Адреса: ${input.address}`);
  return parts.join("\n");
}

function itemsBlock(cart: ResolvedCart): string {
  const rows = cart.lines.map(
    (l) => `  ${l.article}  ${l.name}\n    ${l.qty} × ${l.unitUah} ₴ = ${l.lineUah} ₴`
  );
  return rows.join("\n");
}

/**
 * The manager's copy. Everything needed to raise the invoice, in the order a
 * person filling in 1C wants it: who, how to reach them, who to invoice, where
 * it goes, then the lines.
 */
export function managerEmail(
  no: string,
  input: RequestInput,
  cart: ResolvedCart
): { subject: string; text: string } {
  const lines = [
    `Заявка ${no}`,
    "",
    `Клієнт: ${input.name}`,
    `Телефон: ${input.phone}`,
    input.email ? `E-mail: ${input.email}` : null,
    "",
    input.company ? `Компанія: ${input.company}` : null,
    input.edrpou ? `ЄДРПОУ/ІПН: ${input.edrpou}` : null,
    input.company || input.edrpou ? "" : null,
    deliveryBlock(input),
    "",
    `Позиції (${cart.totalQty} шт.):`,
    itemsBlock(cart),
    "",
    `Разом орієнтовно: ${cart.totalUah} ₴ (${cart.totalEur} EUR, з ПДВ)`,
    "",
    input.comment ? `Коментар клієнта:\n${input.comment}\n` : null,
    cart.dropped.length > 0
      ? `Увага: ці артикули були в кошику, але зняті з публікації: ${cart.dropped.join(", ")}\n`
      : null,
    "Ціни орієнтовні. Остаточна ціна фіксується при виставленні рахунку.",
  ];
  return {
    subject: `Заявка ${no} — ${input.name}`,
    text: lines.filter((l) => l !== null).join("\n"),
  };
}

/**
 * The customer's copy. Its job is to say plainly that this is a request and not
 * an order, and that nobody has taken any money.
 */
export function customerEmail(
  no: string,
  input: RequestInput,
  cart: ResolvedCart,
  locale: Locale
): { subject: string; text: string } {
  const t = dictionary(locale);
  const lines = [
    // No name, and nothing else the sender typed: the address is the sender's
    // to choose, so whatever text the form carried would go out from the
    // shop's own domain to anyone — "Hello <pay to card …>" passes SPF and
    // DKIM (threat assessment). The items and totals come from the catalogue.
    t.requestMailGreeting,
    "",
    t.requestMailBody.replace("{no}", no),
    "",
    `${t.positions}: ${cart.totalQty}`,
    itemsBlock(cart),
    "",
    `${t.requestMailTotal}: ${cart.totalUah} ₴`,
    "",
    t.indicativePrice,
    "",
    t.requestMailClosing,
  ];
  return {
    subject: t.requestMailSubject.replace("{no}", no),
    text: lines.join("\n"),
  };
}
