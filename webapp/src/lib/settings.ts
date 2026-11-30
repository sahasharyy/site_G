/**
 * Site settings (contract §10 — the EUR rate and other parameters).
 *
 * Values are stored as exact strings, not floats: a rate is money-adjacent and
 * has to round-trip byte-for-byte between the admin panel and the storefront.
 */

import { Prisma } from "@/generated/prisma/client";
import type { Db } from "./import/snapshot";

/** EUR→UAH, updated by hand every few quarters. */
export const SETTING_EUR_RATE = "eur_rate";

export class SettingMissingError extends Error {}

/**
 * The rate every euro price is converted at.
 *
 * Throws when unset or nonsensical rather than falling back to a guess: a
 * silently wrong rate produces a catalogue of plausible, wrong prices, which is
 * far worse than a page that refuses to render. The seed always creates the key,
 * so reaching this error means someone cleared it deliberately.
 */
export async function getEurRate(db: Db): Promise<Prisma.Decimal> {
  const row = await db.setting.findUnique({ where: { key: SETTING_EUR_RATE } });
  if (!row) {
    throw new SettingMissingError(
      `Setting "${SETTING_EUR_RATE}" is not set — hryvnia prices cannot be computed. Set it in the admin panel.`
    );
  }
  const rate = new Prisma.Decimal(row.value);
  if (!rate.isFinite() || rate.lessThanOrEqualTo(0)) {
    throw new SettingMissingError(
      `Setting "${SETTING_EUR_RATE}" is "${row.value}", which is not a usable exchange rate.`
    );
  }
  return rate;
}

/** Set the EUR rate, recording who changed it. */
/**
 * How far the rate may move in one save without a second look (QA, H1).
 *
 * The rate changes by a few percent a quarter. A tenfold or hundredfold change
 * is almost always a typo — "4550" for "45.50" — and it reprices the whole
 * storefront the moment it is saved. Above this, the panel asks first.
 */
export const RATE_CONFIRM_THRESHOLD = 0.1;

/** Parse an admin-typed rate ("45,50" or "45.50"); null if it is not a positive number. */
export function parseRate(value: string): Prisma.Decimal | null {
  const cleaned = value.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const rate = new Prisma.Decimal(cleaned);
  return rate.isFinite() && rate.greaterThan(0) ? rate : null;
}

/**
 * Whether moving from `current` to `next` needs an explicit confirmation:
 * a relative change above the threshold, either way. A first rate (no current
 * one) does not — there is nothing on the storefront to get wrong yet.
 */
export function rateChangeNeedsConfirmation(
  current: Prisma.Decimal | null,
  next: Prisma.Decimal,
  threshold = RATE_CONFIRM_THRESHOLD
): boolean {
  if (!current || current.lessThanOrEqualTo(0)) return false;
  return next.minus(current).abs().dividedBy(current).greaterThan(threshold);
}

export async function setEurRate(db: Db, value: string, updatedBy: string): Promise<void> {
  const rate = new Prisma.Decimal(value);
  if (!rate.isFinite() || rate.lessThanOrEqualTo(0)) {
    throw new Error(`"${value}" is not a usable exchange rate`);
  }
  await db.setting.upsert({
    where: { key: SETTING_EUR_RATE },
    create: { key: SETTING_EUR_RATE, value: rate.toString(), updatedBy },
    update: { value: rate.toString(), updatedBy },
  });
}
