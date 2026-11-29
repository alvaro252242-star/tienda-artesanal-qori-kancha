import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";

/** Tipo de cambio de referencia (soles por 1 dólar) que fija el dueño. null = no se muestran dólares. */
export async function getUsdRate(): Promise<number | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("store-settings");
  const supabase = createPublicClient();
  if (!supabase) return null;
  const { data, error } = await supabase.from("store_settings").select("usd_rate").eq("id", true).maybeSingle();
  if (error) console.error("[moneda]", error.message);
  return data?.usd_rate == null ? null : Number(data.usd_rate);
}
