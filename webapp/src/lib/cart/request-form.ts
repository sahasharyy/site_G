/**
 * Validating a customer request (C5).
 *
 * Kept pure and separate from the server action so the rules can be tested
 * directly and so the same rules describe the form's errors and guard the
 * write. What arrives is a `FormData` from a plain HTML form — this file turns
 * that into either a value the database will accept or a list of field errors.
 *
 * Field minimisation is a requirement, not a preference (CLAUDE.md, "Інваріанти
 * безпеки"): the site collects what a manager needs to raise an invoice and
 * call the customer back, and nothing else. There is no field here that exists
 * only because a form usually has one.
 */

import type { ShipMethod } from "@/generated/prisma/client";

export const SHIP_METHODS = ["NP", "COURIER", "PICKUP"] as const;

export interface RequestInput {
  name: string;
  phone: string;
  email: string | null;
  company: string | null;
  edrpou: string | null;
  ship: ShipMethod;
  city: string | null;
  branch: string | null;
  address: string | null;
  comment: string | null;
}

/** Field name → message key. The page turns keys into localised text. */
export type FieldErrors = Partial<Record<keyof RequestInput | "cart", string>>;

export interface Validated {
  ok: boolean;
  value?: RequestInput;
  errors: FieldErrors;
}

/** Field length limits — the server's rule, and the form's `maxlength`. */
export const FIELD_MAX = {
  name: 120,
  phone: 32,
  email: 160,
  company: 200,
  edrpou: 16,
  city: 120,
  branch: 160,
  address: 300,
  comment: 2000,
} as const;
const MAX = FIELD_MAX;

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
}

function orNull(v: string): string | null {
  return v === "" ? null : v;
}

/**
 * Ukrainian phone numbers arrive in every shape a person can type them. The
 * check is only that there are enough digits to be a phone number — rejecting
 * a real customer over a formatting preference costs more than accepting a
 * number a manager has to look at anyway.
 */
function phoneLooksReal(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 9 && digits.length <= 15;
}

/**
 * Deliberately permissive: one `@`, something either side, a dot in the domain.
 * A stricter pattern rejects addresses that exist, and email is optional here
 * anyway — the phone number is how the manager replies.
 */
function emailLooksReal(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** ЄДРПОУ is 8 digits; a private entrepreneur's ІПН is 10. Accept both. */
function edrpouLooksReal(value: string): boolean {
  return /^\d{8}$/.test(value) || /^\d{10}$/.test(value);
}

export function validateRequest(form: FormData, cartSize: number): Validated {
  const errors: FieldErrors = {};

  const name = str(form, "name");
  const phone = str(form, "phone");
  const email = str(form, "email");
  const company = str(form, "company");
  const edrpou = str(form, "edrpou");
  const shipRaw = str(form, "ship");
  const city = str(form, "city");
  const branch = str(form, "branch");
  const address = str(form, "address");
  const comment = str(form, "comment");

  // A request with no lines is not a request. Checked first because it is the
  // one error the customer cannot fix inside this form.
  if (cartSize === 0) errors.cart = "empty";

  if (name.length === 0) errors.name = "required";
  else if (name.length > MAX.name) errors.name = "too_long";

  if (phone.length === 0) errors.phone = "required";
  else if (phone.length > MAX.phone) errors.phone = "too_long";
  else if (!phoneLooksReal(phone)) errors.phone = "invalid";

  if (email.length > MAX.email) errors.email = "too_long";
  else if (email.length > 0 && !emailLooksReal(email)) errors.email = "invalid";

  if (company.length > MAX.company) errors.company = "too_long";

  if (edrpou.length > MAX.edrpou) errors.edrpou = "too_long";
  else if (edrpou.length > 0 && !edrpouLooksReal(edrpou)) errors.edrpou = "invalid";

  const ship = (SHIP_METHODS as readonly string[]).includes(shipRaw)
    ? (shipRaw as ShipMethod)
    : null;
  if (ship === null) errors.ship = "required";

  // Each delivery method needs a different address, and only the one it needs.
  // Asking a customer collecting from the warehouse for their street is how a
  // form acquires fields nobody reads.
  if (ship === "NP") {
    if (city.length === 0) errors.city = "required";
    if (branch.length === 0) errors.branch = "required";
  } else if (ship === "COURIER") {
    if (city.length === 0) errors.city = "required";
    if (address.length === 0) errors.address = "required";
  }

  if (city.length > MAX.city) errors.city = "too_long";
  if (branch.length > MAX.branch) errors.branch = "too_long";
  if (address.length > MAX.address) errors.address = "too_long";
  if (comment.length > MAX.comment) errors.comment = "too_long";

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    errors: {},
    value: {
      name,
      phone,
      email: orNull(email),
      company: orNull(company),
      edrpou: orNull(edrpou),
      ship: ship as ShipMethod,
      // Only the fields the chosen delivery method uses are stored. Minimising
      // at the point of write means a stale value from a changed selection is
      // never persisted at all.
      city: ship === "PICKUP" ? null : orNull(city),
      branch: ship === "NP" ? orNull(branch) : null,
      address: ship === "COURIER" ? orNull(address) : null,
      comment: orNull(comment),
    },
  };
}

/**
 * Request numbers a person can read down the phone: `ЗВ-260908-4F2A`.
 *
 * Date first so a manager can see at a glance how old a request is, then four
 * random characters. Not sequential: a sequential number tells anyone who has
 * one how many requests the company receives, and guessing one would let a
 * stranger fetch it if a confirmation page is ever made shareable.
 */
export function requestNumber(now: Date = new Date(), random: () => number = Math.random): string {
  const yy = String(now.getUTCFullYear()).slice(2);
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(now.getUTCDate()).padStart(2, "0");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1
  let tail = "";
  for (let i = 0; i < 4; i++) tail += alphabet[Math.floor(random() * alphabet.length)];
  return `ЗВ-${yy}${mm}${dd}-${tail}`;
}

/**
 * Whether `value` has the shape requestNumber() produces. The confirmation
 * page reads the number from its own URL, so anything else there was typed by
 * someone: shown as is, it let a link on the shop's own domain say whatever its
 * author wanted ("pay to card … or the request is cancelled") — penetration
 * test of the deployment kit.
 */
export function isRequestNumber(value: string | undefined): value is string {
  return typeof value === "string" && /^ЗВ-\d{6}-[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{4}$/.test(value);
}

/**
 * The request form's bot trap: a field people never see. A submission that
 * fills it is answered as if accepted and nothing is saved or sent.
 */
export const HONEYPOT_FIELD = "contact_ref";
