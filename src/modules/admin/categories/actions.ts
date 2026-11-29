"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage, slugify } from "../utils";

const schema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, { error: "Escribe el nombre" }).max(120),
  slug: z.string().trim().max(80).optional(),
  parentId: z.union([z.uuid(), z.literal("")]).optional(),
  description: z.string().trim().max(2000).optional(),
  icon: z.enum(["ceramic", "handbag", "backpack", "textile", "souvenir", "decor", "accessory", "custom"]).optional(),
  position: z.coerce.number().int().min(0).max(9999).optional(),
  isVisible: z.literal("on").optional(),
  acceptsCustom: z.literal("on").optional(),
  hsCode: z.union([z.literal(""), z.string().trim().regex(/^\d{4}(\.?\d{2}){0,3}$/, { error: "Partida HS: solo números, por ejemplo 6913.90" })]).optional(),
});

export async function saveCategory(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("catalog.manage", "/admin/categorias");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  const d = parsed.data;
  if (d.id && d.parentId === d.id) return { status: "error", message: "Una categoría no puede estar dentro de sí misma" };
  const row = {
    name: d.name,
    slug: slugify(d.slug || d.name),
    parent_id: d.parentId || null,
    description: d.description || null,
    icon: d.icon ?? null,
    position: d.position ?? 0,
    is_visible: d.isVisible === "on",
    accepts_custom_requests: d.acceptsCustom === "on",
    hs_code: d.hsCode || null,
  };
  const supabase = await createClient();
  const { error } = d.id
    ? await supabase.from("categories").update(row).eq("id", d.id)
    : await supabase.from("categories").insert(row);
  if (error) {
    if (error.message.toLowerCase().includes("ciclo") || error.message.includes("cycle")) return { status: "error", message: "Eso crearía un ciclo entre categorías" };
    return { status: "error", message: dbMessage(error.message) };
  }
  updateTag("categories");
  updateTag("products");
  revalidatePath("/admin/categorias");
  return { status: "ok", message: d.id ? "Guardado" : "Categoría creada" };
}

export async function archiveCategory(formData: FormData) {
  await requirePermission("catalog.manage", "/admin/categorias");
  const id = String(formData.get("id"));
  const restore = formData.get("restore") === "1";
  if (!z.uuid().safeParse(id).success) return;
  const supabase = await createClient();
  await supabase.from("categories").update({ archived_at: restore ? null : new Date().toISOString() }).eq("id", id);
  updateTag("categories");
  revalidatePath("/admin/categorias");
}
