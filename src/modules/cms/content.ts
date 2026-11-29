import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { BLOCK_KEYS, DEFAULTS, parseBlock, type SiteContent } from "./blocks";

/**
 * Contenido publicado de la web. En caché unos minutos (por eso una publicación programada
 * aparece como mucho unos minutos después de su hora) y se refresca al publicar.
 */
export async function getSiteContent(): Promise<SiteContent> {
  "use cache";
  cacheLife("minutes");
  cacheTag("cms");
  const supabase = createPublicClient();
  if (!supabase) return DEFAULTS;
  const { data, error } = await supabase.rpc("cms_current");
  if (error) {
    console.error("[contenido]", error.message);
    return DEFAULTS;
  }
  const rows = (data ?? []) as { block_key: string; content: unknown }[];
  const out = { ...DEFAULTS } as Record<string, unknown>;
  for (const k of BLOCK_KEYS) {
    const row = rows.find((r) => r.block_key === k);
    if (row) out[k] = parseBlock(k, row.content);
  }
  return out as SiteContent;
}
