import "server-only";
import { connection } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";

/** Disponibilidad en vivo (sin caché): stock menos reservas, solo ubicaciones que venden online. */
export async function getAvailability(variantIds: string[]): Promise<Record<string, number>> {
  await connection();
  const supabase = createPublicClient();
  if (!supabase || variantIds.length === 0) return {};
  const { data, error } = await supabase.rpc("get_availability", { p_variants: variantIds });
  if (error) console.error("[catálogo] disponibilidad:", error.message);
  return Object.fromEntries(((data ?? []) as { variant_id: string; available: number }[]).map((r) => [r.variant_id, r.available]));
}
