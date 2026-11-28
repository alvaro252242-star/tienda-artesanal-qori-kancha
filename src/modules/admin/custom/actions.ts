"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage, parseMoney } from "../utils";

const MANUAL = ["in_review", "in_production", "quality_check", "finished", "preparing_shipment", "shipped", "delivered", "cancelled"] as const;

function refresh(id: string) {
  revalidatePath(`/admin/personalizados/${id}`);
  revalidatePath("/admin/personalizados");
  revalidatePath(`/cuenta/personalizados/${id}`);
}

export async function changeCustomStatus(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ requestId: z.uuid(), status: z.enum(MANUAL), note: z.string().trim().max(500).optional() })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("custom.manage", "/admin/personalizados");
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_custom_request_status", {
    p_request: parsed.data.requestId, p_status: parsed.data.status, p_note: parsed.data.note || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh(parsed.data.requestId);
  return { status: "ok", message: "Estado actualizado" };
}

export async function sendCustomMessage(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    requestId: z.uuid(), body: z.string().trim().min(1).max(5000), mode: z.enum(["message", "internal", "info_request"]),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Escribe el mensaje" };
  const me = await requirePermission("custom.respond", "/admin/personalizados");
  const supabase = await createClient();
  const { requestId, body, mode } = parsed.data;
  const { error } = mode === "info_request"
    ? await supabase.rpc("request_custom_info", { p_request: requestId, p_message: body })
    : await supabase.from("custom_request_messages").insert({ request_id: requestId, body, is_internal: mode === "internal", author_id: me.userId });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh(requestId);
  return { status: "ok", message: mode === "internal" ? "Nota interna guardada" : "Mensaje enviado al cliente" };
}

/** Crea una cotización (nueva versión) con sus líneas. Si se pide, la envía en el mismo paso. */
export async function saveQuote(_: ActionState, formData: FormData): Promise<ActionState> {
  const base = z.object({
    requestId: z.uuid(),
    productionDays: z.coerce.number().int().min(0).max(365),
    validUntil: z.union([z.iso.date(), z.literal("")]).optional(),
    terms: z.string().trim().max(3000).optional(),
    currency: z.enum(["PEN", "USD"]),
    send: z.enum(["0", "1"]),
  }).safeParse(Object.fromEntries(formData));
  if (!base.success) return { status: "error", message: "Revisa los días de producción y la fecha" };
  await requirePermission("custom.quote", "/admin/personalizados");

  const descriptions = formData.getAll("lineDescription").map((v) => String(v).trim());
  const quantities = formData.getAll("lineQuantity").map((v) => Number(v));
  const prices = formData.getAll("linePrice").map((v) => parseMoney(v));
  const lines: { description: string; quantity: number; unit_price_cents: number; position: number }[] = [];
  for (let i = 0; i < descriptions.length; i++) {
    if (!descriptions[i]) continue;
    const q = quantities[i];
    const p = prices[i];
    if (!Number.isInteger(q) || q < 1 || q > 100000 || p == null) return { status: "error", message: `Revisa la cantidad y el precio de "${descriptions[i]}"` };
    lines.push({ description: descriptions[i].slice(0, 300), quantity: q, unit_price_cents: p, position: i });
  }
  if (lines.length === 0) return { status: "error", message: "Agrega al menos una línea con descripción, cantidad y precio" };
  const shipping = parseMoney(formData.get("shipping")) ?? 0;
  const deposit = parseMoney(formData.get("deposit")) ?? 0;
  const price = lines.reduce((s, l) => s + l.quantity * l.unit_price_cents, 0);
  if (price <= 0) return { status: "error", message: "El total debe ser mayor que cero" };
  if (deposit > price + shipping) return { status: "error", message: "El anticipo no puede ser mayor que el total" };

  const supabase = await createClient();
  const { data: last } = await supabase.from("custom_quotes").select("version").eq("request_id", base.data.requestId)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  const { data: quote, error } = await supabase.from("custom_quotes").insert({
    request_id: base.data.requestId, version: (last?.version ?? 0) + 1, price_cents: price, shipping_cents: shipping,
    deposit_cents: deposit, currency: base.data.currency, production_days: base.data.productionDays,
    valid_until: base.data.validUntil || null, terms: base.data.terms || null,
  }).select("id").single();
  if (error || !quote) return { status: "error", message: dbMessage(error?.message) };
  const { error: lineError } = await supabase.from("custom_quote_lines").insert(lines.map((l) => ({ ...l, quote_id: quote.id })));
  if (lineError) return { status: "error", message: dbMessage(lineError.message) };
  if (base.data.send === "1") {
    const { error: sendError } = await supabase.rpc("send_custom_quote", { p_quote: quote.id });
    if (sendError) return { status: "error", message: `Guardada como borrador. ${dbMessage(sendError.message, "No se pudo enviar.")}` };
  }
  refresh(base.data.requestId);
  return { status: "ok", message: base.data.send === "1" ? "Cotización enviada al cliente" : "Cotización guardada como borrador" };
}

export async function sendQuote(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ requestId: z.uuid(), quoteId: z.uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("custom.quote", "/admin/personalizados");
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_custom_quote", { p_quote: parsed.data.quoteId });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh(parsed.data.requestId);
  return { status: "ok", message: "Cotización enviada" };
}

export async function createProposal(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ requestId: z.uuid(), note: z.string().trim().max(3000).optional() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("custom.quote", "/admin/personalizados");
  const supabase = await createClient();
  const { data: last } = await supabase.from("design_proposals").select("version").eq("request_id", parsed.data.requestId)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("design_proposals").insert({
    request_id: parsed.data.requestId, version: (last?.version ?? 0) + 1, note: parsed.data.note || null,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh(parsed.data.requestId);
  return { status: "ok", message: "Propuesta creada. Ahora sube sus imágenes." };
}

export async function registerProposalImage(requestId: string, proposalId: string, path: string, isAi: boolean) {
  const ids = z.object({ requestId: z.uuid(), proposalId: z.uuid() }).safeParse({ requestId, proposalId });
  if (!ids.success || !path.startsWith(`proposals/${requestId}/${proposalId}/`) || path.includes("..")) {
    return { ok: false, message: "Ruta no válida" };
  }
  await requirePermission("custom.quote", "/admin/personalizados");
  const supabase = await createClient();
  const { count } = await supabase.from("design_proposal_images").select("id", { count: "exact", head: true }).eq("proposal_id", proposalId);
  const { error } = await supabase.from("design_proposal_images").insert({
    proposal_id: proposalId, storage_path: path, is_ai_representation: isAi, position: count ?? 0,
  });
  if (error) return { ok: false, message: dbMessage(error.message) };
  refresh(requestId);
  return { ok: true, message: "Lista" };
}

export async function removeProposalImage(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ requestId: z.uuid(), imageId: z.uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("custom.quote", "/admin/personalizados");
  const supabase = await createClient();
  const { data, error } = await supabase.from("design_proposal_images").delete().eq("id", parsed.data.imageId).select("id");
  if (error || !data?.length) return { status: "error", message: dbMessage(error?.message, "Solo se quitan imágenes de propuestas en borrador") };
  refresh(parsed.data.requestId);
  return { status: "ok", message: "Imagen quitada" };
}

export async function sendProposal(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ requestId: z.uuid(), proposalId: z.uuid() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  await requirePermission("custom.quote", "/admin/personalizados");
  const supabase = await createClient();
  const { error } = await supabase.rpc("send_design_proposal", { p_proposal: parsed.data.proposalId });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh(parsed.data.requestId);
  return { status: "ok", message: "Propuesta enviada al cliente" };
}
