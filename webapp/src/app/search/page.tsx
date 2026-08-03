"use client";

import { use, Suspense } from "react";
import { ListingView } from "@/components/listing-view";

function SearchInner({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = use(searchParams);
  return <ListingView mode="search" query={q || ""} />;
}

export default function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  return (
    <Suspense fallback={null}>
      <SearchInner searchParams={searchParams} />
    </Suspense>
  );
}
