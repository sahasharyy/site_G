"use client";

import { useEffect, useState } from "react";
import { BlueprintCorners } from "@/components/blueprint-corners";

interface AdminUserRow {
  id: number;
  username: string;
  role: "OWNER" | "EDITOR";
  createdAt: string;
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
        setError(data.error ?? "Could not create the user.");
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

  const patch = async (u: AdminUserRow, patch: { role?: string; password?: string }) => {
    const res = await fetch(`/api/admin/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (res.ok) setUsers((prev) => prev.map((x) => (x.id === u.id ? data.user : x)));
    else setError(data.error ?? "Could not update the user.");
  };

  const changeRole = (u: AdminUserRow) => patch(u, { role: u.role === "OWNER" ? "EDITOR" : "OWNER" });

  const resetPassword = async (u: AdminUserRow) => {
    const pw = prompt(`New password for "${u.username}" (min 6 chars):`);
    if (pw == null) return;
    if (pw.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }
    await patch(u, { password: pw });
    setError(null);
  };

  const remove = async (u: AdminUserRow) => {
    if (!confirm(`Delete admin "${u.username}"?`)) return;
    const res = await fetch(`/api/admin/users/${u.id}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) setUsers((prev) => prev.filter((x) => x.id !== u.id));
    else setError(data.error ?? "Could not delete the user.");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 760 }}>
      <form onSubmit={create} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <BlueprintCorners />
        <label className="field" style={{ margin: 0, flex: 1, minWidth: 150 }}>
          <label>Username</label>
          <input className="input" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} placeholder="editor1" required />
        </label>
        <label className="field" style={{ margin: 0, width: 170 }}>
          <label>Password (min 6)</label>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <label className="field" style={{ margin: 0, width: 130 }}>
          <label>Role</label>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as "OWNER" | "EDITOR")}>
            <option value="EDITOR">Editor</option>
            <option value="OWNER">Owner</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 40 }}>Add admin</button>
      </form>

      {error && <div style={{ padding: "10px 14px", border: "1px solid #c0392b", color: "#c0392b", fontSize: 14 }}>{error}</div>}

      <div className="blueprint" style={{ background: "transparent", overflowX: "auto" }}>
        <BlueprintCorners />
        {loading ? (
          <p style={{ padding: 20, margin: 0, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>Loading…</p>
        ) : (
          <table className="table" style={{ margin: 0, minWidth: 560 }}>
            <thead>
              <tr>
                <th>Username</th>
                <th>Role</th>
                <th>Created</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>
                    {u.username}
                    {u.id === currentUserId && <span style={{ marginLeft: 8, fontSize: 11, color: "var(--color-accent)" }}>(you)</span>}
                  </td>
                  <td>{u.role === "OWNER" ? "Owner" : "Editor"}</td>
                  <td style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{new Date(u.createdAt).toLocaleDateString("en-GB")}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button type="button" className="btn btn-ghost" onClick={() => changeRole(u)}>Make {u.role === "OWNER" ? "editor" : "owner"}</button>
                    <button type="button" className="btn btn-ghost" onClick={() => resetPassword(u)}>Reset password</button>
                    {u.id !== currentUserId && (
                      <button type="button" className="btn btn-ghost" style={{ color: "#c0392b" }} onClick={() => remove(u)}>Delete</button>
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
