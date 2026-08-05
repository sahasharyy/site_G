import { ReviewsManager } from "@/components/admin/reviews-manager";

export const dynamic = "force-dynamic";

export default function AdminReviewsPage() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Reviews</h1>
      <ReviewsManager />
    </div>
  );
}
