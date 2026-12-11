/**
 * Cart and request-form markup (C5). Server components throughout.
 *
 * Every control is a plain `<form>` posting to a Server Action, so the cart
 * works with JavaScript switched off for the same reason the catalogue does:
 * the page that arrives is the finished page, and the browser's own form
 * handling does the rest.
 */

import Link from "next/link";
import { dictionary, localePath, type Locale } from "@/lib/locale";
import type { ResolvedCart } from "@/lib/cart/lines";
import { FIELD_MAX, HONEYPOT_FIELD, type FieldErrors } from "@/lib/cart/request-form";
import { setQuantityAction, removeFromCartAction } from "@/lib/cart/actions";
import { submitRequestAction } from "@/lib/cart/request-action";

const money = (v: string, locale: Locale) =>
  `${Number(v).toLocaleString(locale === "en" ? "en-US" : "uk-UA", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })} ₴`;

/** The indicative-price notice CLAUDE.md requires on the card and in the cart. */
export function IndicativeNotice({ locale }: { locale: Locale }) {
  const t = dictionary(locale);
  return (
    <p
      style={{
        fontSize: 13,
        lineHeight: 1.5,
        color: "color-mix(in srgb, var(--color-text) 65%, transparent)",
        margin: "12px 0 0",
      }}
    >
      {t.indicativePrice}
    </p>
  );
}

export function CartTable({ cart, locale }: { cart: ResolvedCart; locale: Locale }) {
  const t = dictionary(locale);

  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
      <thead>
        <tr style={{ borderBottom: "1px solid var(--color-divider)", textAlign: "left" }}>
          <th style={{ padding: "8px 0", fontWeight: 600 }}>{t.article}</th>
          <th style={{ padding: "8px 0", fontWeight: 600 }}>
            <span className="visually-hidden">{t.product}</span>
          </th>
          <th style={{ padding: "8px 0", fontWeight: 600, width: 150 }}>{t.quantity}</th>
          <th style={{ padding: "8px 0", fontWeight: 600, textAlign: "right", width: 120 }}>
            {t.lineTotal}
          </th>
          <th style={{ width: 90 }}>
            <span className="visually-hidden">{t.remove}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {cart.lines.map((line) => (
          <tr key={line.article} style={{ borderBottom: "1px solid var(--color-divider)" }}>
            <td style={{ padding: "12px 0", fontFamily: "var(--font-mono, monospace)" }}>
              {line.article}
            </td>
            <td style={{ padding: "12px 8px" }}>
              <Link
                href={localePath(locale, `product/${line.slug}`)}
                style={{ color: "var(--color-accent)" }}
              >
                {line.name}
              </Link>
              <div
                style={{
                  fontSize: 12,
                  color: "color-mix(in srgb, var(--color-text) 65%, transparent)",
                }}
              >
                {money(line.unitUah, locale)} × {line.qty}
              </div>
            </td>
            <td style={{ padding: "12px 0" }}>
              {/* A quantity box with its own submit, so changing it needs no
                  script. The button is what makes it work without one. */}
              <form action={setQuantityAction} style={{ display: "flex", gap: 6 }}>
                <input type="hidden" name="article" value={line.article} />
                <input type="hidden" name="locale" value={locale} />
                <input
                  type="number"
                  name="qty"
                  min={1}
                  max={999}
                  defaultValue={line.qty}
                  aria-label={`${t.quantity}: ${line.article}`}
                  style={{ width: 70, padding: "5px 7px", border: "1px solid var(--color-divider)" }}
                />
                <button type="submit" className="btn-ghost" style={{ padding: "5px 9px", fontSize: 12 }}>
                  {t.update}
                </button>
              </form>
            </td>
            <td style={{ padding: "12px 0", textAlign: "right", fontWeight: 600 }}>
              {money(line.lineUah, locale)}
            </td>
            <td style={{ padding: "12px 0", textAlign: "right" }}>
              <form action={removeFromCartAction}>
                <input type="hidden" name="article" value={line.article} />
                <input type="hidden" name="locale" value={locale} />
                <button
                  type="submit"
                  className="btn-ghost"
                  style={{ padding: "5px 9px", fontSize: 12 }}
                >
                  {t.remove}
                </button>
              </form>
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td colSpan={3} style={{ padding: "16px 0", fontWeight: 600 }}>
            {t.cartTotal}
          </td>
          <td style={{ padding: "16px 0", textAlign: "right", fontWeight: 700, fontSize: 18 }}>
            {money(cart.totalUah, locale)}
          </td>
          <td />
        </tr>
      </tfoot>
    </table>
  );
}

export function DroppedNotice({ dropped, locale }: { dropped: string[]; locale: Locale }) {
  if (dropped.length === 0) return null;
  const t = dictionary(locale);
  return (
    <div
      className="blueprint"
      style={{ padding: "12px 14px", marginBottom: 18, fontSize: 14 }}
      role="status"
    >
      {t.cartDropped} <strong>{dropped.join(", ")}</strong>
    </div>
  );
}

// ── The request form ─────────────────────────────────────────────────────────

function errorText(key: string | undefined, locale: Locale): string | null {
  if (!key) return null;
  const t = dictionary(locale);
  switch (key) {
    case "required":
      return t.errRequired;
    case "invalid":
      return t.errInvalid;
    case "too_long":
      return t.errTooLong;
    case "empty":
      return t.errEmptyCart;
    case "rate_limited":
      return t.errRateLimited;
    case "write_failed":
      return t.errWriteFailed;
    default:
      return t.errInvalid;
  }
}

function Field({
  name,
  label,
  locale,
  errors,
  values,
  type = "text",
  required = false,
  hint,
  textarea = false,
  note,
}: {
  name: string;
  label: string;
  locale: Locale;
  errors: FieldErrors;
  values: Record<string, string>;
  type?: string;
  required?: boolean;
  hint?: string;
  textarea?: boolean;
  /** Shown instead of "(optional)" when a field is needed only sometimes. */
  note?: string;
}) {
  const t = dictionary(locale);
  const err = errorText((errors as Record<string, string | undefined>)[name], locale);
  const id = `f-${name}`;
  // The browser stops typing at the server's limit, so "too long" is caught
  // while typing — with or without JavaScript — rather than after a round trip.
  const maxLength = (FIELD_MAX as Record<string, number>)[name];
  const describedBy = err ? `${id}-err` : hint ? `${id}-hint` : undefined;

  return (
    <label htmlFor={id} style={{ display: "block", marginBottom: 14 }}>
      <span style={{ display: "block", fontSize: 13, marginBottom: 4, fontWeight: 500 }}>
        {label}
        {!required && (
          <span style={{ fontWeight: 400, color: "color-mix(in srgb, var(--color-text) 65%, transparent)" }}>
            {" "}
            ({note ?? t.requestOptional})
          </span>
        )}
      </span>
      {textarea ? (
        <textarea
          id={id}
          name={name}
          rows={4}
          required={required}
          maxLength={maxLength}
          defaultValue={values[name] ?? ""}
          aria-invalid={err ? true : undefined}
          aria-describedby={describedBy}
          style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--color-divider)", font: "inherit" }}
        />
      ) : (
        <input
          id={id}
          name={name}
          type={type}
          required={required}
          maxLength={maxLength}
          defaultValue={values[name] ?? ""}
          aria-invalid={err ? true : undefined}
          aria-describedby={describedBy}
          style={{ width: "100%", padding: "7px 9px", border: "1px solid var(--color-divider)", font: "inherit" }}
        />
      )}
      {err && (
        <span id={`${id}-err`} style={{ display: "block", fontSize: 12, color: "#b3261e", marginTop: 3 }}>
          {err}
        </span>
      )}
      {!err && hint && (
        <span
          id={`${id}-hint`}
          style={{ display: "block", fontSize: 12, marginTop: 3, color: "color-mix(in srgb, var(--color-text) 65%, transparent)" }}
        >
          {hint}
        </span>
      )}
    </label>
  );
}

export function RequestForm({
  locale,
  errors,
  values,
}: {
  locale: Locale;
  errors: FieldErrors;
  values: Record<string, string>;
}) {
  const t = dictionary(locale);
  const cartError = errorText(errors.cart, locale);
  const ship = values.ship ?? "NP";

  return (
    <form action={submitRequestAction} method="post">
      <input type="hidden" name="locale" value={locale} />

      {cartError && (
        <div
          role="alert"
          className="blueprint"
          style={{ padding: "12px 14px", marginBottom: 18, fontSize: 14, color: "#b3261e" }}
        >
          {cartError}
        </div>
      )}

      <fieldset style={{ border: 0, padding: 0, margin: "0 0 22px" }}>
        <legend style={{ font: "600 16px/1.2 var(--font-heading)", marginBottom: 10 }}>
          {t.requestContacts}
        </legend>
        <Field name="name" label={t.requestName} locale={locale} errors={errors} values={values} required />
        <Field name="phone" label={t.requestPhone} locale={locale} errors={errors} values={values} required type="tel" />
        <Field
          name="email"
          label={t.requestEmail}
          locale={locale}
          errors={errors}
          values={values}
          type="email"
          hint={t.requestEmailHint}
        />
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: "0 0 22px" }}>
        <legend style={{ font: "600 16px/1.2 var(--font-heading)", marginBottom: 10 }}>
          {t.requestInvoicing}
        </legend>
        <Field name="company" label={t.requestCompany} locale={locale} errors={errors} values={values} />
        <Field name="edrpou" label={t.requestEdrpou} locale={locale} errors={errors} values={values} />
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: "0 0 22px" }}>
        <legend style={{ font: "600 16px/1.2 var(--font-heading)", marginBottom: 10 }}>
          {t.requestDelivery}
        </legend>

        {/* Radios rather than a select with script behind it: every delivery
            method's fields are on the page at once, so choosing one never
            depends on JavaScript having run. */}
        <div style={{ display: "flex", gap: 18, marginBottom: 14, flexWrap: "wrap" }}>
          {(
            [
              ["NP", t.requestShipNp],
              ["COURIER", t.requestShipCourier],
              ["PICKUP", t.requestShipPickup],
            ] as const
          ).map(([value, label]) => (
            <label key={value} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>
              <input type="radio" name="ship" value={value} defaultChecked={ship === value} />
              {label}
            </label>
          ))}
        </div>
        {errors.ship && (
          <p role="alert" style={{ fontSize: 12, color: "#b3261e", marginTop: -8 }}>
            {errorText(errors.ship, locale)}
          </p>
        )}

        {/* Not "(optional)": each is required by some delivery methods. All
            three are on the page whatever is chosen, so the note says which. */}
        <Field name="city" label={t.requestCity} locale={locale} errors={errors} values={values} note={t.requestForDelivery} />
        <Field name="branch" label={t.requestBranch} locale={locale} errors={errors} values={values} note={t.requestForNp} />
        <Field name="address" label={t.requestAddress} locale={locale} errors={errors} values={values} note={t.requestForCourier} />
      </fieldset>

      <Field name="comment" label={t.requestComment} locale={locale} errors={errors} values={values} textarea />

      {/* A trap for form-filling bots: hidden from people, screen readers and
          the tab order, so only a script fills it in (threat assessment). */}
      <div className="visually-hidden" aria-hidden="true">
        <label>
          Leave empty
          <input type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <button type="submit" className="btn" style={{ padding: "10px 20px", fontSize: 15 }}>
        {t.requestSubmit}
      </button>
    </form>
  );
}
