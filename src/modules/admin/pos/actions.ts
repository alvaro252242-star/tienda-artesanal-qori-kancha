"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage, parseMoney } from "../utils";

export type PosProduct = {
  variant_id: string; product_name: string; variant_title: string | null; sku: string; barcode: string | null;
  price_cents: number; available: number; tracked: boolean;
};

function refresh() {
  updateTag("products");
  revalidatePath("/admin/caja");
  revalidatePath("/admin/inventario");
}

export async function searchPos(sessionId: string, q: string): Promise<{ ok: boolean; items: PosProduct[]; message?: string }> {
  if (!z.uuid().safeParse(sessionId).success) return { ok: false, items: [], message: "Caja no válida" };
  await requirePermission("pos.sell", "/admin/caja");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pos_catalog", { p_session: sessionId, p_search: q.trim().slice(0, 80) || undefined });
  if (error) return { ok: false, items: [], message: dbMessage(error.message) };
  return { ok: true, items: ((data ?? []) as PosProduct[]).map((p) => ({ ...p, price_cents: Number(p.price_cents) })) };
}

const saleSchema = z.object({
  sessionId: z.uuid(),
  items: z.array(z.object({ variant_id: z.uuid(), quantity: z.number().int().min(1).max(10000) })).min(1).max(100),
  payments: z.array(z.object({ method: z.string().regex(/^[a-z]+$/), amount_cents: z.number().int().min(1), reference: z.string().max(80).optional() })).max(5),
  discountCents: z.number().int().min(0),
  customerEmail: z.union([z.email(), z.literal("")]).optional(),
  customerName: z.string().trim().max(160).optional(),
  isTest: z.boolean().optional(),
});

export async function posSale(input: z.input<typeof saleSchema>) {
  const parsed = saleSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, message: "Revisa la venta: productos, montos o correo" };
  const d = parsed.data;
  await requirePermission("pos.sell", "/admin/caja");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pos_sale", {
    p_session: d.sessionId, p_items: d.items, p_payments: d.payments, p_discount_cents: d.discountCents,
    p_customer_email: d.customerEmail || undefined, p_customer_name: d.customerName || undefined, p_is_test: d.isTest ?? false,
  });
  if (error || !data) return { ok: false as const, message: dbMessage(error?.message, "No se pudo registrar la venta") };
  refresh();
  const r = data as { order_id: string; number: string; total_cents: number; change_cents: number };
  return { ok: true as const, number: r.number, total: Number(r.total_cents), change: Number(r.change_cents) };
}

export async function openSession(_: ActionState, formData: FormData): Promise<ActionState> {
  const loc = z.uuid().safeParse(formData.get("location"));
  if (!loc.success) return { status: "error", message: "Elige la ubicación" };
  const raw = String(formData.get("opening") ?? "").trim();
  const cents = raw === "" ? 0 : parseMoney(raw);
  if (cents == null) return { status: "error", message: "Escribe el monto inicial, por ejemplo 100 o 100.50" };
  await requirePermission("pos.cash", "/admin/caja");
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_cash_session", { p_location: loc.data, p_opening_cents: cents });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath("/admin/caja");
  return { status: "ok", message: "Caja abierta" };
}

export async function cashAdjust(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("session"));
  const cents = parseMoney(formData.get("amount"));
  const note = String(formData.get("note") ?? "").trim();
  if (!id.success || !cents) return { status: "error", message: "Escribe un monto válido" };
  const direction = formData.get("direction") === "out" ? -1 : 1;
  await requirePermission("pos.cash", "/admin/caja");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cash_adjust", { p_session: id.data, p_amount_cents: direction * cents, p_note: note });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath("/admin/caja");
  return { status: "ok", message: direction > 0 ? "Ingreso registrado" : "Retiro registrado" };
}

export async function closeSession(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("session"));
  const raw = String(formData.get("counted") ?? "").trim();
  const cents = raw === "0" ? 0 : parseMoney(raw);
  if (!id.success || cents == null) return { status: "error", message: "Escribe cuánto efectivo contaste" };
  await requirePermission("pos.cash", "/admin/caja");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("close_cash_session", {
    p_session: id.data, p_counted_cents: cents, p_note: String(formData.get("note") ?? "").trim() || undefined,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath("/admin/caja");
  const diff = Number(data ?? 0);
  return { status: "ok", message: diff === 0 ? "Caja cerrada, cuadra exacto" : `Caja cerrada con diferencia de ${(diff / 100).toFixed(2)}` };
}

export async function voidSale(_: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("order"));
  if (!id.success) return { status: "error", message: "Venta no válida" };
  await requirePermission("pos.refund", "/admin/caja");
  const supabase = await createClient();
  const { error } = await supabase.rpc("pos_void_sale", { p_order: id.data, p_reason: String(formData.get("reason") ?? "") });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh();
  return { status: "ok", message: "Venta anulada y stock devuelto" };
}
