/**
 * Datos públicos de Supabase. La clave publicable puede ir al navegador:
 * la seguridad la garantizan las políticas RLS de la base de datos.
 */
export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
