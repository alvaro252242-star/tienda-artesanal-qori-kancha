"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../utils";

function refresh() {
  updateTag("products");
  revalidatePath("/admin/inventario");
}

export async function transferStock(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    code: z.string().trim().min(2, { error: "Escribe o escanea el código" }).max(64),
    from: z.uuid({ error: "Elige el origen" }),
    to: z.uuid({ error: "Elige el destino" }),
    quantity: z.coerce.number().int().min(1, { error: "La cantidad debe ser al menos 1" }).max(100000),
    reason: z.string().trim().max(300).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  const d = parsed.data;
  if (d.from === d.to) return { status: "error", message: "El origen y el destino deben ser distintos" };
  await requirePermission("inventory.transfer", "/admin/inventario");
  const supabase = await createClient();
  const { data: found } = await supabase.rpc("find_variant_by_code", { p_code: d.code });
  const v = found?.[0];
  if (!v) return { status: "error", message: "No hay ningún producto con ese código o SKU" };
  const { error } = await supabase.rpc("transfer_inventory", {
    p_variant: v.variant_id, p_from: d.from, p_to: d.to, p_quantity: d.quantity, p_reason: d.reason || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh();
  return { status: "ok", message: `Transferidas ${d.quantity} de ${v.product_name}` };
}

export async function startCount(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ location: z.uuid({ error: "Elige la ubicación" }), note: z.string().trim().max(300).optional() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  await requirePermission("inventory.count", "/admin/inventario/conteos");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_inventory_count", { p_location: parsed.data.location, p_note: parsed.data.note || null });
  if (error || !data) return { status: "error", message: dbMessage(error?.message) };
  revalidatePath("/admin/inventario/conteos");
  redirect(`/admin/inventario/conteos/${data}`);
}

export async function saveCount(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Conteo no válido" };
  const lines: { variant_id: string; counted: number }[] = [];
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("c_") || String(v).trim() === "") continue;
    const n = Number(String(v).trim());
    if (!Number.isInteger(n) || n < 0) return { status: "error", message: "Las cantidades deben ser números enteros, sin negativos" };
    lines.push({ variant_id: k.slice(2), counted: n });
  }
  if (!lines.length) return { status: "error", message: "Escribe al menos una cantidad contada" };
  await requirePermission("inventory.count", "/admin/inventario/conteos");
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_count_lines", { p_count: id.data, p_lines: lines });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath(`/admin/inventario/conteos/${id.data}`);
  return { status: "ok", message: `Guardado: ${lines.length} producto${lines.length === 1 ? "" : "s"} contado${lines.length === 1 ? "" : "s"}` };
}

export async function closeCount(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Conteo no válido" };
  const apply = formData.get("command") === "apply";
  await requirePermission(apply ? "inventory.adjust" : "inventory.count", "/admin/inventario/conteos");
  const supabase = await createClient();
  const { data, error } = apply
    ? await supabase.rpc("apply_inventory_count", { p_count: id.data })
    : await supabase.rpc("cancel_inventory_count", { p_count: id.data });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh();
  revalidatePath(`/admin/inventario/conteos/${id.data}`);
  revalidatePath("/admin/inventario/conteos");
  return { status: "ok", message: apply ? `Conteo aplicado: ${data ?? 0} producto${data === 1 ? "" : "s"} corregido${data === 1 ? "" : "s"}` : "Conteo cancelado" };
}

const locationSchema = z.object({
  id: z.uuid().optional(),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,20}$/, { error: "Código de 2 a 20 letras o números, sin espacios" }),
  name: z.string().trim().min(2, { error: "Escribe el nombre" }).max(120),
  kind: z.enum(["store", "warehouse", "workshop"]),
});

export async function saveLocation(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = locationSchema.safeParse({
    id: formData.get("id") || undefined, code: formData.get("code"), name: formData.get("name"), kind: formData.get("kind"),
  });
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  await requirePermission("settings.manage", "/admin/inventario/ubicaciones");
  const d = parsed.data;
  const row = {
    code: d.code, name: d.name, kind: d.kind,
    sells_online: formData.get("sellsOnline") === "on", sells_pos: formData.get("sellsPos") === "on",
    is_active: d.id ? formData.get("isActive") === "on" : true,
  };
  const supabase = await createClient();
  if (d.id && !row.is_active) {
    const { data: stock } = await supabase.from("inventory").select("on_hand").eq("location_id", d.id).gt("on_hand", 0).limit(1);
    if (stock?.length) return { status: "error", message: "Esta ubicación todavía tiene stock. Transfiérelo a otra antes de desactivarla." };
  }
  const { data, error } = d.id
    ? await supabase.from("inventory_locations").update(row).eq("id", d.id).select("id")
    : await supabase.from("inventory_locations").insert(row).select("id");
  if (error || !data?.length) return { status: "error", message: dbMessage(error?.message) };
  refresh();
  revalidatePath("/admin/inventario/ubicaciones");
  return { status: "ok", message: d.id ? "Ubicación guardada" : "Ubicación creada" };
}
