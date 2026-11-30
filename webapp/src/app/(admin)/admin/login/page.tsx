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

export default function AdminLoginPage() {
  const router = useRouter();
  // Empty, not "admin": no account by that name exists, and a prefilled name
  // is half a guess handed to whoever opens the page (QA).
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<null | "credentials" | "limited" | "network">(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        router.push(destination());
        router.refresh();
        return;
      }
      setError(res.status === 429 ? "limited" : "credentials");
    } catch {
      setError("network");
    }
    setSubmitting(false);
  };

  const message = {
    credentials: "Неправильне ім'я користувача або пароль.",
    limited: "Забагато спроб. Зачекайте 15 хвилин і спробуйте знову.",
    network: "Немає зв'язку з сервером. Спробуйте ще раз.",
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--color-bg)" }}>
      <form onSubmit={submit} className="blueprint" style={{ background: "transparent", padding: 36, width: "min(400px,100%)", display: "flex", flexDirection: "column", gap: 18 }}>
        <BlueprintCorners />
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span style={{ font: "600 24px/1 var(--font-heading)", letterSpacing: ".16em" }}>GEBERIT</span>
          <span style={{ width: 1, height: 20, background: "var(--color-divider)" }} />
          <span style={{ font: "600 10px/1.1 var(--font-heading)", letterSpacing: ".1em", color: "var(--color-accent)", textTransform: "uppercase" }}>Admin</span>
        </div>
        <h1 style={{ margin: 0, font: "600 20px/1.2 var(--font-heading)" }}>Вхід в адміністрування</h1>
        <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
          Каталог, наявність, ціни, імпорт і заявки клієнтів.
        </p>
        <label className="field" htmlFor="login-username">
          <span>Ім&apos;я користувача</span>
          <input id="login-username" className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field" htmlFor="login-password">
          <span>Пароль</span>
          <input id="login-password" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && (
          <span role="alert" style={{ fontSize: 13, color: "#b3261e" }}>
            {message[error]}
          </span>
        )}
        <button type="submit" className="btn btn-primary" disabled={submitting} style={{ height: 44 }}>
          Увійти
        </button>
      </form>
    </main>
  );
}
