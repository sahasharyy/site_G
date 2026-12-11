"use client";

import { useEffect, useState } from "react";
import { BlueprintCorners } from "@/components/blueprint-corners";

/** Mirrors MIN_PASSWORD_LENGTH in lib/admin-auth (that module is server-only); the API enforces it. */
const MIN_PASSWORD = 12;

interface AdminUserRow {
  id: number;
  username: string;
  role: "OWNER" | "EDITOR";
  createdAt: string;
  twoFactor: boolean;
}

export function UsersManager({ currentUserId }: { currentUserId: number }) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"OWNER" | "EDITOR">("EDITOR");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    fetch("/api/admin/users")
      .then((r) => r.json())
      .then((data) => setUsers(data.users ?? []))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, role }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Не вдалося створити користувача.");
        return;
      }
      setUsers((prev) => [...prev, data.user].sort((a, b) => a.id - b.id));
      setUsername("");
      setPassword("");
      setRole("EDITOR");
    } finally {
      setBusy(false);
    }
  };

  const patch = async (u: AdminUserRow, patch: { role?: string; password?: string; resetTwoFactor?: boolean }) => {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (res.ok) setUsers((prev) => prev.map((x) => (x.id === u.id ? data.user : x)));
    else setError(data.error ?? "Не вдалося змінити користувача.");
  };

  const changeRole = (u: AdminUserRow) => patch(u, { role: u.role === "OWNER" ? "EDITOR" : "OWNER" });

  const resetPassword = async (u: AdminUserRow) => {
    const pw = prompt(`Новий пароль для "${u.username}" (щонайменше ${MIN_PASSWORD} символів):`);
    if (pw == null) return;
    if (pw.length < MIN_PASSWORD) {
      setError(`Пароль має містити щонайменше ${MIN_PASSWORD} символів`);
      return;
    }
    await patch(u, { password: pw });
    setError(null);
  };

  const resetTwoFactor = async (u: AdminUserRow) => {
    if (!confirm(`Скинути двофакторний вхід для "${u.username}"? Наступного входу користувач налаштує застосунок заново, а всі його сесії буде завершено.`)) return;
    await patch(u, { resetTwoFactor: true });
  };

  const remove = async (u: AdminUserRow) => {
    if (!confirm(`Видалити адміністратора "${u.username}"?`)) return;
    const res = await fetch(`/api/admin/users/${u.id}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) setUsers((prev) => prev.filter((x) => x.id !== u.id));
    else setError(data.error ?? "Не вдалося видалити користувача.");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 760 }}>
      <form onSubmit={create} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <BlueprintCorners />
        <label className="field" style={{ margin: 0, flex: 1, minWidth: 150 }}>
          <span>Ім&apos;я користувача</span>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="editor1" required />
        </label>
        <label className="field" style={{ margin: 0, width: 170 }}>
          <span>Пароль (від {MIN_PASSWORD} символів)</span>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={MIN_PASSWORD} autoComplete="new-password" required />
        </label>
        <label className="field" style={{ margin: 0, width: 130 }}>
          <span>Роль</span>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as "OWNER" | "EDITOR")}>
            <option value="EDITOR">Редактор</option>
            <option value="OWNER">Власник</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 40 }}>Додати</button>
      </form>

      {error && <div style={{ padding: "10px 14px", border: "1px solid #b3261e", color: "#b3261e", fontSize: 14 }} role="alert">{error}</div>}

      <div className="blueprint" style={{ background: "transparent", overflowX: "auto" }}>
        <BlueprintCorners />
        {loading ? (
          <p style={{ padding: 20, margin: 0, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>Завантаження…</p>
        ) : (
          <table className="table" style={{ margin: 0, minWidth: 560 }}>
            <thead>
              <tr>
                <th>Користувач</th>
                <th>Роль</th>
                <th>Створено</th>
                <th>Вхід із кодом</th>
                <th><span className="visually-hidden">Дії</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>
                    {u.username}
                    {u.id === currentUserId && <span style={{ marginLeft: 8, fontSize: 11, color: "var(--color-accent)" }}>(ви)</span>}
                  </td>
                  <td>{u.role === "OWNER" ? "Власник" : "Редактор"}</td>
                  <td style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{new Date(u.createdAt).toLocaleDateString("uk-UA")}</td>
                  <td style={{ fontSize: 13 }}>{u.twoFactor ? "налаштовано" : "налаштує при вході"}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button type="button" className="btn btn-ghost" onClick={() => changeRole(u)}>{u.role === "OWNER" ? "Зробити редактором" : "Зробити власником"}</button>
                    <button type="button" className="btn btn-ghost" onClick={() => resetPassword(u)}>Змінити пароль</button>
                    {u.twoFactor && (
                      <button type="button" className="btn btn-ghost" onClick={() => resetTwoFactor(u)}>Скинути код</button>
                    )}
                    {u.id !== currentUserId && (
                      <button type="button" className="btn btn-ghost" style={{ color: "#b3261e" }} onClick={() => remove(u)}>Видалити</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
