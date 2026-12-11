import Link from "next/link";
import { prisma } from "@/lib/db";
import { getEurRate, parseRate, RATE_CONFIRM_THRESHOLD, SETTING_EUR_RATE } from "@/lib/settings";
import { setRateAction } from "@/lib/admin/actions";
import { PageTitle, Panel, Notice, Label, inputStyle } from "@/components/admin/ui";
import { isOwner } from "@/lib/admin-guard";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Site settings — in practice, the EUR rate (contract §10).
 *
 * The rate is the most consequential number here: every hryvnia price on the
 * storefront is computed from it at render time, so changing it reprices the
 * whole catalogue at once. Hence OWNER only, and hence the preview of what a
 * sample position will cost afterwards — a mistyped rate should be visible
 * before it is saved, not after a customer quotes it back.
 */
export default async function SettingsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await isOwner())) notFound();
  const params = await props.searchParams;

  const [row, sample] = await Promise.all([
    prisma.setting.findUnique({ where: { key: SETTING_EUR_RATE } }),
    prisma.product.findFirst({
      where: { isPublished: true },
      select: { article: true, nameUk: true, priceEur: true },
      orderBy: { priceEur: "desc" },
    }),
  ]);

  let rate: string | null = null;
  try {
    rate = (await getEurRate(prisma)).toString();
  } catch {
    rate = null;
  }

  // A large change comes back here to be confirmed (see setRateAction).
  const proposed = typeof params.confirm === "string" ? parseRate(params.confirm) : null;
  const changePct =
    proposed && rate
      ? `${(((Number(proposed) - Number(rate)) / Number(rate)) * 100).toLocaleString("uk-UA", {
          maximumFractionDigits: 0,
          signDisplay: "always",
        })}%`
      : "";
  const uah = (eur: number, r: number) =>
    (eur * r).toLocaleString("uk-UA", { maximumFractionDigits: 0 });

  return (
    <div>
      <PageTitle hint="Курс оновлюється вручну раз на кілька кварталів. Гривневі ціни ніде не зберігаються — вони рахуються з цього курсу під час рендеру, тому зміна діє одразу на всій вітрині.">
        Налаштування
      </PageTitle>

      {params.saved && <Notice kind="ok">Курс збережено. Ціни на вітрині вже перераховані.</Notice>}
      {params.error === "rate" && (
        <Notice kind="error">Це не схоже на курс. Потрібне додатне число, наприклад 45.50.</Notice>
      )}
      {rate === null && (
        <Notice kind="warn">
          Курс не встановлено — сторінки з цінами не рендеряться, поки його немає. Це навмисно:
          показати ціну за вигаданим курсом гірше, ніж не показати нічого.
        </Notice>
      )}

      {proposed && rate && (
        <Panel style={{ maxWidth: 520, marginBottom: 16, borderColor: "var(--color-danger, #b3261e)" }}>
          <Label>Підтвердіть зміну курсу</Label>
          <p style={{ fontSize: 15, lineHeight: 1.6, margin: "0 0 10px" }}>
            Курс зміниться з <strong>{rate}</strong> на <strong>{proposed.toString()}</strong> —{" "}
            <strong>{changePct}</strong>
            . Це більше ніж {RATE_CONFIRM_THRESHOLD * 100}% за раз — часто так виглядає зайва чи
            пропущена цифра.
          </p>
          {sample && (
            <p style={{ fontSize: 14, lineHeight: 1.6, margin: "0 0 14px" }}>
              {sample.article}: <strong>{uah(Number(sample.priceEur), Number(rate))} ₴</strong> →{" "}
              <strong>{uah(Number(sample.priceEur), Number(proposed))} ₴</strong> на вітрині, одразу.
            </p>
          )}
          <form action={setRateAction} style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <input type="hidden" name="rate" value={proposed.toString()} />
            <input type="hidden" name="confirm" value={proposed.toString()} />
            <button type="submit" className="btn" style={{ padding: "9px 18px" }}>
              Так, змінити на {proposed.toString()}
            </button>
            <Link href="/admin/settings" style={{ fontSize: 14 }}>
              Скасувати
            </Link>
          </form>
        </Panel>
      )}

      <Panel style={{ maxWidth: 520 }}>
        <form action={setRateAction}>
          <Label>Курс EUR → UAH</Label>
          <input
            name="rate"
            defaultValue={rate ?? ""}
            inputMode="decimal"
            required
            aria-label="Курс EUR до UAH"
            style={inputStyle}
          />
          <p
            style={{
              fontSize: 12,
              margin: "8px 0 14px",
              color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
            }}
          >
            {row?.updatedAt
              ? `Востаннє змінено ${row.updatedAt.toISOString().slice(0, 16).replace("T", " ")}${
                  row.updatedBy ? ` — ${row.updatedBy}` : ""
                }`
              : "Ще не змінювався."}
          </p>
          <button type="submit" className="btn" style={{ padding: "9px 18px" }}>
            Зберегти курс
          </button>
        </form>
      </Panel>

      {sample && rate && (
        <Panel style={{ maxWidth: 520, marginTop: 16 }}>
          <Label>Перевірка на живій позиції</Label>
          <div style={{ fontSize: 14, lineHeight: 1.7 }}>
            <div style={{ fontFamily: "var(--font-mono, monospace)" }}>{sample.article}</div>
            <div>{sample.nameUk}</div>
            <div style={{ marginTop: 6 }}>
              {sample.priceEur.toString()} € × {rate} ={" "}
              <strong>
                {(Number(sample.priceEur) * Number(rate)).toLocaleString("uk-UA", {
                  maximumFractionDigits: 0,
                })}{" "}
                ₴
              </strong>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
