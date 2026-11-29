"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage, parseMoney } from "../utils";

const optionalUuid = z.union([z.uuid(), z.literal("")]).optional();

export async function createProduction(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    kind: z.enum(["stock", "custom"]),
    title: z.string().trim().min(2, { error: "Escribe qué se va a producir" }).max(200),
    quantity: z.coerce.number().int().min(1, { error: "La cantidad debe ser al menos 1" }).max(100000),
    code: z.string().trim().max(64).optional(),
    location: optionalUuid,
    request: optionalUuid,
    assigned: optionalUuid,
    due: z.union([z.iso.date(), z.literal("")]).optional(),
    notes: z.string().trim().max(2000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  const d = parsed.data;
  await requirePermission("production.manage", "/admin/produccion");
  const supabase = await createClient();
  let variant: string | null = null;
  if (d.kind === "stock") {
    if (!d.code) return { status: "error", message: "Escribe o escanea el SKU del producto a reponer" };
    const { data: found } = await supabase.rpc("find_variant_by_code", { p_code: d.code });
    if (!found?.[0]) return { status: "error", message: "No hay ningún producto con ese código o SKU" };
    variant = found[0].variant_id;
  } else if (!d.request) {
    return { status: "error", message: "Elige el pedido personalizado" };
  }
  const { data, error } = await supabase.rpc("create_production_order", {
    p_title: d.title, p_quantity: d.quantity, p_variant: variant ?? undefined,
    p_location: d.kind === "stock" ? d.location || undefined : undefined,
    p_request: d.kind === "custom" ? d.request || undefined : undefined,
    p_assigned: d.assigned || undefined, p_due: d.due || undefined, p_notes: d.notes || undefined,
  });
  if (error || !data) return { status: "error", message: dbMessage(error?.message) };
  revalidatePath("/admin/produccion");
  redirect(`/admin/produccion/${data}`);
}

export async function changeProductionStatus(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    id: z.uuid(), status: z.enum(["in_progress", "quality_check", "cancelled"]), note: z.string().trim().max(2000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Revisa los datos" };
  await requirePermission("production.manage", "/admin/produccion");
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_production_status", {
    p_order: parsed.data.id, p_status: parsed.data.status, p_note: parsed.data.note || undefined,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath(`/admin/produccion/${parsed.data.id}`);
  revalidatePath("/admin/produccion");
  return { status: "ok", message: "Estado actualizado" };
}

export async function approveProduction(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), quantity: z.coerce.number().int().min(0).max(100000) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Indica cuántas piezas salieron bien" };
  await requirePermission("production.approve", "/admin/produccion");
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_production", { p_order: parsed.data.id, p_quantity: parsed.data.quantity });
  if (error) return { status: "error", message: dbMessage(error.message) };
  updateTag("products");
  revalidatePath(`/admin/produccion/${parsed.data.id}`);
  revalidatePath("/admin/produccion");
  revalidatePath("/admin/inventario");
  return { status: "ok", message: "Producción aprobada" };
}

export async function saveProductionCost(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: "Orden no válida" };
  const cents = parseMoney(formData.get("cost"));
  if (cents == null) return { status: "error", message: "Escribe un monto válido, por ejemplo 85.50" };
  await requirePermission("finance.manage", "/admin/produccion");
  const supabase = await createClient();
  // El costo va en una tabla de finanzas aparte: quien solo ve producción no lo ve.
  const { error } = await supabase.rpc("set_production_cost", { p_order: id.data, p_cost_cents: cents });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath(`/admin/produccion/${id.data}`);
  return { status: "ok", message: "Costo guardado" };
}

/** Registra un avance (con foto ya subida desde el navegador al bucket privado "production"). */
export async function addProductionUpdate(id: string, body: string, imagePath: string | null, share: boolean) {
  const ok = z.object({ id: z.uuid(), body: z.string().trim().max(2000) }).safeParse({ id, body });
  if (!ok.success) return { ok: false, message: "Revisa el comentario" };
  if (imagePath && (imagePath.includes("..") || !imagePath.includes(`/${id}/`))) return { ok: false, message: "Ruta no válida" };
  await requirePermission("production.manage", "/admin/produccion");
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_production_update", {
    p_order: id, p_body: body.trim() || undefined, p_image: imagePath ?? undefined, p_share: share,
  });
  if (error) return { ok: false, message: dbMessage(error.message) };
  revalidatePath(`/admin/produccion/${id}`);
  return { ok: true, message: share ? "Avance publicado para el cliente" : "Avance guardado" };
}
