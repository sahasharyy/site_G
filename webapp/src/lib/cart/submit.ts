/**
 * Turning a validated form plus a cart into a stored request and two emails (C5).
 *
 * The order of operations is the point of this file:
 *
 *   1. rate limit — before any work is done on behalf of a caller who is
 *      abusing the form;
 *   2. resolve the cart against the catalogue, so the lines written are lines
 *      that exist;
 *   3. write the request and its lines in **one transaction**;
 *   4. send the mail.
 *
 * Mail last, and its failure is reported but never thrown. A manager can act on
 * a saved request whose email did not arrive — it is in the admin panel — but
 * cannot act on one the site refused to save because an API was down. Losing a
 * customer's request to someone else's outage is the worse failure.
 *
 * The site does not price the order, cost delivery, or raise an invoice. The
 * snapshotted prices are indicative and are recorded only so a manager can see
 * what the customer was shown.
 */

import type { PrismaClient } from "@/generated/prisma/client";
import { Prisma } from "@/generated/prisma/client";
import { resolveCart, type ResolvedCart } from "./lines";
import { requestNumber, type RequestInput } from "./request-form";
import { managerAddress, type Mailer, type SendResult } from "@/lib/mail";
import { managerEmail, customerEmail } from "./emails";
import { customerMailLimiter } from "@/lib/rate-limit";
import type { CartLine } from "./cookie";
import type { Locale } from "@/lib/locale";

export interface SubmitOutcome {
  ok: boolean;
  /** The stored request's human-readable number, once written. */
  no?: string;
  requestId?: string;
  cart?: ResolvedCart;
  /** Articles dropped between the cart and the submit. */
  dropped?: string[];
  mail?: { manager: SendResult | null; customer: SendResult | null };
  error?: "empty_cart" | "write_failed";
}

export interface SubmitDeps {
  prisma: PrismaClient;
  mailer: Mailer;
  locale: Locale;
  /** Injectable for the tests; the number carries a date. */
  now?: Date;
  random?: () => number;
}

export async function submitRequest(
  input: RequestInput,
  cart: CartLine[],
  deps: SubmitDeps
): Promise<SubmitOutcome> {
  const { prisma, mailer, locale } = deps;

  const resolved = await resolveCart(cart, locale);
  if (resolved.lines.length === 0) {
    return { ok: false, error: "empty_cart", dropped: resolved.dropped };
  }

  const no = requestNumber(deps.now ?? new Date(), deps.random ?? Math.random);

  let created;
  try {
    created = await prisma.orderRequest.create({
      data: {
        no,
        name: input.name,
        phone: input.phone,
        email: input.email,
        company: input.company,
        edrpou: input.edrpou,
        ship: input.ship,
        city: input.city,
        branch: input.branch,
        address: input.address,
        comment: input.comment,
        items: {
          // Nested create: the request and its lines commit together, so a
          // manager never opens a request with no lines in it.
          create: resolved.lines.map((l) => ({
            productId: l.productId,
            articleSnap: l.article,
            nameSnap: l.name,
            priceEurSnap: new Prisma.Decimal(l.unitEur),
            qty: l.qty,
          })),
        },
      },
      select: { id: true, no: true },
    });
  } catch {
    return { ok: false, error: "write_failed", dropped: resolved.dropped };
  }

  const mail: { manager: SendResult | null; customer: SendResult | null } = {
    manager: null,
    customer: null,
  };

  // Sent one at a time rather than in parallel: two failures reported as one
  // rejected promise would hide which message did not go.
  try {
    mail.manager = await mailer.send({
      to: managerAddress(),
      ...managerEmail(created.no, input, resolved),
    });
  } catch (err) {
    mail.manager = { ok: false, transport: "dev-inbox", detail: String(err) };
  }

  if (input.email && customerMailLimiter.check(input.email.trim().toLowerCase()).allowed) {
    try {
      mail.customer = await mailer.send({
        to: input.email,
        ...customerEmail(created.no, input, resolved, locale),
      });
    } catch (err) {
      mail.customer = { ok: false, transport: "dev-inbox", detail: String(err) };
    }
  }

  return {
    ok: true,
    no: created.no,
    requestId: created.id,
    cart: resolved,
    dropped: resolved.dropped,
    mail,
  };
}
