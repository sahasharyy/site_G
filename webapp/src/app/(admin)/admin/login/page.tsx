"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BlueprintCorners } from "@/components/blueprint-corners";

/**
 * Where to go after signing in: the admin page the proxy sent us from
 * (`?next=`), or the dashboard. Only a path inside the panel — never an
 * absolute URL or `//host`, which would turn the login form into an open
 * redirect.
 */
function destination(): string {
  if (typeof window === "undefined") return "/admin";
  const next = new URLSearchParams(window.location.search).get("next");
  return next && /^\/admin(\/|$|\?)/.test(next) && !next.startsWith("//") ? next : "/admin";
}

type Step = "password" | "code" | "enroll";
type Problem = "credentials" | "limited" | "network" | "code";
interface Enrollment {
  secret: string;
  uri: string;
  qr: string;
}

/**
 * Two steps (owner's decision after the threat assessment): the password,
 * then a code from the authenticator app — or, at an account's first sign-in,
 * a QR code to set the app up. The password is sent again with the code; the
 * server keeps nothing half-signed-in in between.
 */
export default function AdminLoginPage() {
  const router = useRouter();
  // Empty, not "admin": no account by that name exists, and a prefilled name
  // is half a guess handed to whoever opens the page (QA).
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<Step>("password");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [error, setError] = useState<null | Problem>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(step === "password" ? { username, password } : { username, password, code }),
      });
      if (res.ok) {
        router.push(destination());
        router.refresh();
        return;
      }
      if (res.status === 429) {
        setError("limited");
      } else {
        const body = (await res.json().catch(() => ({}))) as { next?: Step; error?: string } & Partial<Enrollment>;
        if (body.next === "code" || body.next === "enroll") {
          if (body.next === "enroll" && body.qr && body.secret && body.uri) {
            setEnrollment({ qr: body.qr, secret: body.secret, uri: body.uri });
          }
          setStep(body.next);
          setCode("");
          if (body.error === "invalid_code") setError("code");
        } else {
          setStep("password");
          setError("credentials");
        }
      }
    } catch {
      setError("network");
    }
    setSubmitting(false);
  };

  const back = () => {
    setStep("password");
    setCode("");
    setError(null);
  };

  const message: Record<Problem, string> = {
    credentials: "Неправильне ім'я користувача або пароль.",
    limited: "Забагато спроб. Зачекайте 15 хвилин і спробуйте знову.",
    network: "Немає зв'язку з сервером. Спробуйте ще раз.",
    code: "Код не підходить. Введіть новий код із застосунку.",
  };
  const muted = { margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" } as const;

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--color-bg)" }}>
      <form onSubmit={submit} className="blueprint" style={{ background: "transparent", padding: 36, width: "min(420px,100%)", display: "flex", flexDirection: "column", gap: 18 }}>
        <BlueprintCorners />
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span style={{ font: "600 24px/1 var(--font-heading)", letterSpacing: ".16em" }}>GEBERIT</span>
          <span style={{ width: 1, height: 20, background: "var(--color-divider)" }} />
          <span style={{ font: "600 10px/1.1 var(--font-heading)", letterSpacing: ".1em", color: "var(--color-accent)", textTransform: "uppercase" }}>Admin</span>
        </div>
        <h1 style={{ margin: 0, font: "600 20px/1.2 var(--font-heading)" }}>Вхід в адміністрування</h1>

        {step === "password" && (
          <>
            <p style={muted}>Каталог, наявність, ціни, імпорт і заявки клієнтів.</p>
            <label className="field" htmlFor="login-username">
              <span>Ім&apos;я користувача</span>
              <input id="login-username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
            </label>
            <label className="field" htmlFor="login-password">
              <span>Пароль</span>
              <input id="login-password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </label>
          </>
        )}

        {step === "enroll" && enrollment && (
          <>
            <p style={muted}>
              Вхід в адмінку захищено другим кроком. Налаштуйте його один раз: відкрийте на телефоні
              застосунок-автентифікатор (Google Authenticator, Microsoft Authenticator, 1Password тощо)
              і відскануйте код.
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL made on the server */}
            <img src={enrollment.qr} alt="QR-код для застосунку-автентифікатора" width={200} height={200} style={{ alignSelf: "center", imageRendering: "pixelated", background: "#fff" }} />
            <p style={muted}>
              Не сканується? Введіть у застосунку ключ вручну:{" "}
              <code style={{ fontSize: 13, userSelect: "all", whiteSpace: "nowrap" }}>{enrollment.secret}</code>
              {" · "}
              <a href={enrollment.uri}>відкрити в застосунку на цьому телефоні</a>
            </p>
          </>
        )}

        {step === "code" && <p style={muted}>Введіть шестизначний код із застосунку-автентифікатора для {username}.</p>}

        {step !== "password" && (
          <label className="field" htmlFor="login-code">
            <span>{step === "enroll" ? "Код із застосунку, щоб завершити налаштування" : "Код"}</span>
            <input
              id="login-code"
              className="input"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ""))}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              autoFocus
            />
          </label>
        )}

        {error && (
          <span role="alert" style={{ fontSize: 13, color: "#b3261e" }}>
            {message[error]}
          </span>
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting} style={{ height: 44 }}>
          {step === "password" ? "Увійти" : "Підтвердити"}
        </button>
        {step !== "password" && (
          <button type="button" className="btn-ghost" onClick={back} style={{ height: 36 }}>
            Назад
          </button>
        )}
      </form>
    </main>
  );
}
