"use client";

import { useToast } from "@/context/toast-context";

export function Toast() {
  const { toast } = useToast();
  if (!toast) return null;

  return (
    <div
      style={{
        position: "fixed",
        left: "50%",
        bottom: 28,
        transform: "translateX(-50%)",
        zIndex: 60,
        background: "var(--color-accent-900)",
        color: "var(--color-bg)",
        padding: "13px 20px",
        display: "flex",
        alignItems: "center",
        gap: 10,
        boxShadow: "var(--shadow-lg)",
        animation: "gb-toast-in .25s ease",
      }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 6 9 17l-5-5" />
      </svg>
      <span style={{ fontSize: 14 }}>{toast}</span>
    </div>
  );
}
