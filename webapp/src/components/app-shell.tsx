"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Header } from "./header";
import { Footer } from "./footer";
import { CompareBar } from "./compare-bar";
import { Toast } from "./toast";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  // The admin panel has its own chrome — render it bare.
  if (pathname?.startsWith("/admin")) {
    return <>{children}</>;
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Header />
      <main style={{ flex: 1 }}>
        <div style={{ maxWidth: 1240, margin: "0 auto", padding: "0 24px" }}>{children}</div>
      </main>
      <CompareBar />
      <Footer />
      <Toast />
    </div>
  );
}
