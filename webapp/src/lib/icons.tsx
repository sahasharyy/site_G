import type { CSSProperties } from "react";

export type CategoryId = "flush" | "frames" | "wc" | "basin" | "shower" | "piping";

const PATHS: Record<CategoryId, React.ReactNode> = {
  flush: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <rect x="8" y="8" width="3" height="8" rx="1.5" />
      <rect x="13" y="8" width="3" height="8" rx="1.5" />
    </>
  ),
  frames: (
    <>
      <rect x="4" y="3" width="16" height="18" />
      <line x1="4" y1="9" x2="20" y2="9" />
      <line x1="12" y1="9" x2="12" y2="21" />
      <line x1="4" y1="3" x2="20" y2="9" />
    </>
  ),
  wc: (
    <>
      <path d="M6 4h8v5H6z" />
      <path d="M5 9h10a5 5 0 0 1-4 5v3h-2v-3a5 5 0 0 1-4-5z" />
    </>
  ),
  basin: (
    <>
      <path d="M4 11h16v1a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z" />
      <path d="M12 11V6a2 2 0 0 1 2-2h2" />
    </>
  ),
  shower: (
    <>
      <path d="M12 3v3" />
      <path d="M6 9a6 6 0 0 1 12 0z" />
      <line x1="9" y1="13" x2="9" y2="15" />
      <line x1="12" y1="14" x2="12" y2="17" />
      <line x1="15" y1="13" x2="15" y2="15" />
    </>
  ),
  piping: (
    <>
      <rect x="2" y="7" width="4" height="4" />
      <rect x="14" y="14" width="4" height="4" />
      <path d="M6 9h6a4 4 0 0 1 4 4v1" />
    </>
  ),
};

export function isCategoryId(cat: string): cat is CategoryId {
  return cat in PATHS;
}

export function CategoryIcon({
  cat,
  size = 30,
  strokeWidth = 1.4,
  style,
}: {
  cat: string;
  size?: number;
  strokeWidth?: number;
  style?: CSSProperties;
}) {
  const path = isCategoryId(cat) ? PATHS[cat] : PATHS.flush;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      {path}
    </svg>
  );
}
