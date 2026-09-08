"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BlueprintCorners } from "@/components/blueprint-corners";

export default function AdminLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(false);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      if (res.ok) {
        router.push("/admin");
        router.refresh();
      } else {
        setError(true);
        setSubmitting(false);
      }
    } catch {
      setError(true);
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "var(--color-bg)" }}>
      <form onSubmit={submit} className="blueprint" style={{ background: "transparent", padding: 36, width: "min(400px,100%)", display: "flex", flexDirection: "column", gap: 18 }}>
        <BlueprintCorners />
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <span style={{ font: "600 24px/1 var(--font-heading)", letterSpacing: ".16em" }}>GEBERIT</span>
          <span style={{ width: 1, height: 20, background: "var(--color-divider)" }} />
          <span style={{ font: "600 10px/1.1 var(--font-heading)", letterSpacing: ".1em", color: "var(--color-accent)", textTransform: "uppercase" }}>Admin</span>
        </div>
        <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
          Sign in to manage products, stock, orders and promo codes.
        </p>
        <label className="field">
          <label>Username</label>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
        </label>
        <label className="field">
          <label>Password</label>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        {error && <span style={{ fontSize: 13, color: "#c0392b" }}>Wrong username or password.</span>}
        <button type="submit" className="btn btn-primary" disabled={submitting} style={{ height: 44 }}>
          Log in
        </button>
      </form>
    </div>
  );
}
