import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";

export type PublicReview = { id: string; rating: number; title: string | null; body: string | null; author: string; createdAt: string };

/** Reseñas aprobadas de un producto (sin datos privados del autor). */
export async function getProductReviews(productId: string): Promise<{ reviews: PublicReview[]; average: number | null; total: number }> {
  "use cache";
  cacheLife("minutes");
  cacheTag("reviews", `reviews-${productId}`);
  const supabase = createPublicClient();
  if (!supabase) return { reviews: [], average: null, total: 0 };
  const { data, error } = await supabase.rpc("product_reviews", { p_product: productId, p_limit: 20 });
  if (error) {
    console.error("[catálogo] reseñas:", error.message);
    return { reviews: [], average: null, total: 0 };
  }
  const rows = (data ?? []) as { id: string; rating: number; title: string | null; body: string | null; author: string; created_at: string; avg_rating: number; total: number }[];
  return {
    reviews: rows.map((r) => ({ id: r.id, rating: r.rating, title: r.title, body: r.body, author: r.author, createdAt: r.created_at })),
    average: rows[0] ? Number(rows[0].avg_rating) : null,
    total: rows[0]?.total ?? 0,
  };
}
