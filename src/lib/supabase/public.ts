import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabasePublishableKey, supabaseUrl } from "./config";

/**
 * Cliente sin sesión (rol anónimo) para datos públicos de la tienda que se pueden
 * guardar en caché: catálogo publicado, categorías, opciones de entrega.
 * Como no lleva cookies, nunca ve borradores ni datos privados.
 */
export function createPublicClient() {
  if (!isSupabaseConfigured) return null;
  return createSupabaseClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** URL pública de un archivo del bucket "catalog" (imágenes aprobadas). */
export function catalogImageUrl(path: string | null | undefined) {
  if (!path || !supabaseUrl) return null;
  return `${supabaseUrl}/storage/v1/object/public/catalog/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** URL pública de un archivo del bucket "cms" (imágenes de la portada). */
export function cmsImageUrl(path: string | null | undefined) {
  if (!path || !supabaseUrl) return null;
  return `${supabaseUrl}/storage/v1/object/public/cms/${path.split("/").map(encodeURIComponent).join("/")}`;
}
