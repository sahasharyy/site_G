"use client";

import { use, Suspense } from "react";
import { ListingView } from "@/components/listing-view";

export default function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense fallback={null}>
      <ListingView mode="category" catId={id} />
    </Suspense>
  );
}
