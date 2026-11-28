import "server-only";
import { createClient } from "@/lib/supabase/server";

export type CategoryOption = { id: string; label: string };

/** Categorías como lista con sangría ("Cerámicas › Jarrones") para los selectores del panel. */
export async function getCategoryOptions(): Promise<CategoryOption[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("categories").select("id, parent_id, name, position").is("archived_at", null)
    .order("position").order("name");
  const rows = data ?? [];
  const out: CategoryOption[] = [];
  const walk = (parent: string | null, prefix: string) => {
    for (const c of rows.filter((r) => r.parent_id === parent)) {
      out.push({ id: c.id, label: prefix + c.name });
      walk(c.id, `${prefix}${c.name} › `);
    }
  };
  walk(null, "");
  return out;
}

export async function getLocations() {
  const supabase = await createClient();
  const { data } = await supabase.from("inventory_locations").select("id, code, name").eq("is_active", true).order("code");
  return data ?? [];
}
