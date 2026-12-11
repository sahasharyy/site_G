/**
 * What a position costs, and in which currency (contract §4 and §8a).
 *
 * The chain is fixed and short: the catalogue price in EUR, replaced by an
 * active override if there is one, converted to hryvnia at either that
 * override's own rate or the global one from Setting `eur_rate`.
 *
 * **VAT is already inside every euro figure here.** The contract fixes it at
 * 20 % across the whole catalogue and carries `vat_included` as an explicit
 * constant so that a feed which ever starts exporting net prices is refused
 * rather than imported 20 % wrong. Nothing in this file adds VAT on top; the
 * only thing it will tell you is how much of a price already *is* VAT.
 *
 * Hryvnia is never stored. It is computed at render time, because the rate is
 * updated by hand every few quarters and a stored figure would be a second,
 * silently stale source of truth.
 *
 * All arithmetic runs through Decimal. Money in binary floating point drifts,
 * and it drifts in the direction of a price that does not match the invoice.
 */

import { Prisma } from "@/generated/prisma/client";

const D = Prisma.Decimal;
type Decimalish = Prisma.Decimal | number | string;

/** Included in every stored price, never added to one. */
export const VAT_RATE = new D("0.20");

export interface OverrideInput {
  priceEur: Decimalish;
  /** Null means open-ended — the case the admin panel has to keep surfacing. */
  validUntil: Date | null;
  /** Null means the global rate applies. */
  rateOverride: Decimalish | null;
}

export interface PriceInputs {
  /** `Product.priceEur` — the catalogue price from the feed. */
  priceEur: Decimalish;
  /** The position's price override, if it has one. May be expired. */
  override?: OverrideInput | null;
  /** EUR→UAH from Setting `eur_rate`. */
  globalRate: Decimalish;
  /** Overridable so tests are not time-dependent. */
  now?: Date;
}

export interface ResolvedPrice {
  /** Effective price in EUR, VAT included, two decimals. */
  eur: string;
  /** Effective price in hryvnia at the applicable rate, two decimals. */
  uah: string;
  /** How much of `eur` is VAT. Not an addition — a breakdown. */
  vatEur: string;
  priceSource: "catalogue" | "override";
  /** The rate actually used, as a string so it round-trips exactly. */
  rate: string;
  rateSource: "global" | "override";
  /**
   * True when the position has an override that has lapsed, so the catalogue
   * price applies. Worth surfacing: an override that quietly stopped applying
   * looks identical to one that never existed.
   */
  overrideExpired: boolean;
  /** Always true. Present so callers cannot forget and add VAT again. */
  vatIncluded: true;
}

/** Midnight UTC of a date, so comparisons are by day and not by clock time. */
function startOfDayUtc(d: Date): number {
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/**
 * Is this override in force?
 *
 * Open-ended overrides never lapse. A dated one applies through the whole of
 * `valid_until` — "акційна ціна до кінця вересня" with 2026-09-30 means the
 * 30th is still the promotional day, not the first day back at full price.
 *
 * Expiry is decided here, at read time, rather than by deleting rows on a
 * schedule. A lapsed override stays visible in the admin panel and in the
 * journal, and the price is right the moment the date passes whether or not
 * any sweep has run.
 */
export function isOverrideActive(override: OverrideInput | null | undefined, now: Date = new Date()): boolean {
  if (!override) return false;
  if (override.validUntil === null) return true;
  return startOfDayUtc(override.validUntil) >= startOfDayUtc(now);
}

/**
 * Resolve the price a customer is shown.
 *
 * The figure is indicative: the binding price is the one on the invoice the
 * manager raises. That wording is a legal requirement on the product page and
 * in the basket, and it belongs in the template, not here.
 */
export function resolvePrice(inputs: PriceInputs): ResolvedPrice {
  const now = inputs.now ?? new Date();
  const active = isOverrideActive(inputs.override, now);
  const hasOverride = !!inputs.override;

  const eur = active ? new D(inputs.override!.priceEur) : new D(inputs.priceEur);

  const overrideRate = active && inputs.override!.rateOverride !== null ? new D(inputs.override!.rateOverride!) : null;
  const rate = overrideRate ?? new D(inputs.globalRate);

  if (rate.lessThanOrEqualTo(0)) {
    throw new Error(`EUR rate must be greater than zero, got ${rate.toString()}`);
  }

  // VAT contained in a gross price: gross × 20/120, not gross × 20 %.
  const vatEur = eur.mul(VAT_RATE).div(VAT_RATE.add(1));

  return {
    eur: eur.toFixed(2),
    uah: eur.mul(rate).toFixed(2),
    vatEur: vatEur.toFixed(2),
    priceSource: active ? "override" : "catalogue",
    rate: rate.toString(),
    rateSource: overrideRate ? "override" : "global",
    overrideExpired: hasOverride && !active,
    vatIncluded: true,
  };
}
