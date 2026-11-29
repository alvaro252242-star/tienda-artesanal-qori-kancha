"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "../utils";

const STATUSES = ["preparing", "shipped", "in_transit", "delivered", "cancelled"] as const;

export async function changeOrderStatus(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ orderId: z.uuid(), number: z.string(), status: z.enum(STATUSES), note: z.string().trim().max(500).optional() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission(parsed.data.status === "cancelled" ? "orders.cancel" : "orders.update_status", "/admin/pedidos");
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_order_status", {
    p_order: parsed.data.orderId, p_status: parsed.data.status, p_note: parsed.data.note || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  updateTag("products"); // cancelar libera stock
  revalidatePath(`/admin/pedidos/${parsed.data.number}`);
  return { status: "ok", message: "Estado actualizado" };
}

export async function verifyPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z
    .object({ paymentId: z.uuid(), number: z.string(), decision: z.enum(["approve", "reject"]), reason: z.string().trim().max(300).optional() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("payments.verify", "/admin/pagos");
  if (parsed.data.decision === "reject" && !parsed.data.reason) return { status: "error", message: "Escribe el motivo del rechazo" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("verify_manual_payment", {
    p_payment: parsed.data.paymentId, p_approve: parsed.data.decision === "approve", p_reason: parsed.data.reason || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  updateTag("products"); // aprobar descuenta stock
  revalidatePath(`/admin/pedidos/${parsed.data.number}`);
  revalidatePath("/admin/pagos");
  return { status: "ok", message: parsed.data.decision === "approve" ? "Pago aprobado" : "Pago rechazado" };
}

export async function addOrderNote(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ orderId: z.uuid(), number: z.string(), body: z.string().trim().min(1).max(2000) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Escribe la nota" };
  const me = await requirePermission("orders.notes", "/admin/pedidos");
  const supabase = await createClient();
  const { error } = await supabase.from("order_notes").insert({ order_id: parsed.data.orderId, body: parsed.data.body, author_id: me.userId });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath(`/admin/pedidos/${parsed.data.number}`);
  return { status: "ok", message: "Nota guardada" };
}

export async function registerShipment(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    orderId: z.uuid(), number: z.string(),
    carrier: z.string().trim().min(2, { error: "Indica la empresa de envío" }).max(80),
    tracking: z.string().trim().max(80).optional(),
    trackingUrl: z.union([z.literal(""), z.url({ protocol: /^https$/, error: "El enlace debe empezar con https://" })]).optional(),
    packages: z.coerce.number().int().min(1).max(50).optional(),
    weightKg: z.string().optional(),
    note: z.string().trim().max(500).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  await requirePermission("shipping.manage", "/admin/pedidos");
  const d = parsed.data;
  const kg = d.weightKg?.trim() ? Number(d.weightKg.replace(",", ".")) : null;
  if (kg != null && (!Number.isFinite(kg) || kg <= 0 || kg > 1000)) return { status: "error", message: "Peso no válido (en kilos)" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_shipment", {
    p_order: d.orderId, p_carrier: d.carrier, p_tracking: d.tracking || null, p_tracking_url: d.trackingUrl || null,
    p_packages: d.packages ?? 1, p_weight_g: kg == null ? null : Math.round(kg * 1000), p_note: d.note || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath(`/admin/pedidos/${d.number}`);
  revalidatePath("/admin/pedidos");
  return { status: "ok", message: "Despacho registrado: el pedido quedó como enviado" };
}
