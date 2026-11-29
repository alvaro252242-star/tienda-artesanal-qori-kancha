"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAccess, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage } from "@/modules/admin/utils";

async function myCustomerId() {
  const me = await requireUser("/cuenta");
  const supabase = await createClient();
  const { data } = await supabase.from("customers").select("id").eq("profile_id", me.userId).maybeSingle();
  return { me, supabase, customerId: data?.id as string | undefined };
}

export async function updateProfile(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    fullName: z.string().trim().min(2, { error: "Escribe tu nombre" }).max(160),
    phone: z.string().trim().max(40).optional(),
    country: z.union([z.string().trim().regex(/^[A-Za-z]{2}$/), z.literal("")]).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  const { me, supabase, customerId } = await myCustomerId();
  if (!customerId) return { status: "error", message: "No encontramos tu ficha de cliente" };
  const marketing = formData.get("marketing") === "on";
  const [{ error }, { error: pErr }] = await Promise.all([
    supabase.from("customers").update({
      full_name: parsed.data.fullName, phone: parsed.data.phone || null,
      country: parsed.data.country ? parsed.data.country.toUpperCase() : null, accepts_marketing: marketing,
    }).eq("id", customerId),
    supabase.from("profiles").update({ full_name: parsed.data.fullName }).eq("id", me.userId),
  ]);
  if (error || pErr) return { status: "error", message: dbMessage((error ?? pErr)?.message) };
  revalidatePath("/cuenta", "layout");
  return { status: "ok", message: "Datos guardados" };
}

const addressSchema = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  label: z.string().trim().max(60).optional(),
  recipient: z.string().trim().min(2, { error: "Indica quién recibe" }).max(160),
  line1: z.string().trim().min(3, { error: "Escribe la dirección" }).max(300),
  line2: z.string().trim().max(300).optional(),
  city: z.string().trim().min(2, { error: "Escribe la ciudad" }).max(120),
  region: z.string().trim().max(120).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().regex(/^[A-Za-z]{2}$/, { error: "País en 2 letras (PE, US…)" }),
  phone: z.string().trim().max(40).optional(),
});

export async function saveAddress(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = addressSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa la dirección" };
  const { supabase, customerId } = await myCustomerId();
  if (!customerId) return { status: "error", message: "No encontramos tu ficha de cliente" };
  const d = parsed.data;
  const row = {
    label: d.label || null, recipient: d.recipient, line1: d.line1, line2: d.line2 || null, city: d.city,
    region: d.region || null, postal_code: d.postalCode || null, country: d.country.toUpperCase(), phone: d.phone || null,
  };
  const res = d.id
    ? await supabase.from("addresses").update(row).eq("id", d.id).select("id").single()
    : await supabase.from("addresses").insert({ ...row, customer_id: customerId }).select("id").single();
  if (res.error || !res.data) return { status: "error", message: dbMessage(res.error?.message) };
  if (formData.get("makeDefault") === "on") await supabase.rpc("set_default_address", { p_address: res.data.id });
  revalidatePath("/cuenta/perfil");
  return { status: "ok", message: d.id ? "Dirección actualizada" : "Dirección guardada" };
}

export async function addressCommand(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ id: z.uuid(), command: z.enum(["default", "delete"]) }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  const { supabase } = await myCustomerId();
  const { error } = parsed.data.command === "default"
    ? await supabase.rpc("set_default_address", { p_address: parsed.data.id })
    : await supabase.from("addresses").delete().eq("id", parsed.data.id);
  if (error) return { status: "error", message: dbMessage(error.message) };
  revalidatePath("/cuenta/perfil");
  return { status: "ok", message: parsed.data.command === "default" ? "Predeterminada" : "Dirección borrada" };
}

/** Marca o desmarca un favorito. Sin sesión, pide ingresar. */
export async function toggleFavorite(productId: string, slug: string): Promise<{ ok: boolean; favorite?: boolean; login?: boolean; message?: string }> {
  if (!z.uuid().safeParse(productId).success) return { ok: false, message: "Producto no válido" };
  const me = await getAccess();
  if (!me) return { ok: false, login: true };
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("id").eq("profile_id", me.userId).maybeSingle();
  if (!c) return { ok: false, message: "No encontramos tu ficha de cliente" };
  const { data: existing } = await supabase.from("favorites").select("product_id").eq("customer_id", c.id).eq("product_id", productId).maybeSingle();
  const { error } = existing
    ? await supabase.from("favorites").delete().eq("customer_id", c.id).eq("product_id", productId)
    : await supabase.from("favorites").insert({ customer_id: c.id, product_id: productId });
  if (error) return { ok: false, message: dbMessage(error.message) };
  revalidatePath("/cuenta/favoritos");
  revalidatePath(`/productos/${slug}`);
  return { ok: true, favorite: !existing };
}

export async function submitReview(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({
    orderItemId: z.uuid(), productId: z.uuid(),
    rating: z.coerce.number().int().min(1, { error: "Elige de 1 a 5 estrellas" }).max(5),
    title: z.string().trim().max(120).optional(),
    body: z.string().trim().max(4000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa tu reseña" };
  const { supabase, customerId } = await myCustomerId();
  if (!customerId) return { status: "error", message: "No encontramos tu ficha de cliente" };
  const { error } = await supabase.from("reviews").insert({
    product_id: parsed.data.productId, customer_id: customerId, order_item_id: parsed.data.orderItemId,
    rating: parsed.data.rating, title: parsed.data.title || null, body: parsed.data.body || null,
  });
  if (error) return { status: "error", message: error.message.includes("duplicate") ? "Ya reseñaste este producto" : dbMessage(error.message, "Solo puedes reseñar productos de pedidos entregados.") };
  revalidatePath("/cuenta/resenas");
  return { status: "ok", message: "¡Gracias! Tu reseña se publicará cuando la revisemos." };
}

export async function requestReturn(_: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = z.object({ orderId: z.uuid(), reason: z.string().trim().min(5, { error: "Cuéntanos el motivo" }).max(2000) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  const items: { order_item_id: string; quantity: number }[] = [];
  for (const [k, v] of formData.entries()) {
    if (!k.startsWith("qty_")) continue;
    const id = k.slice(4);
    const q = Number.parseInt(String(v));
    if (z.uuid().safeParse(id).success && q > 0) items.push({ order_item_id: id, quantity: q });
  }
  await requireUser("/cuenta/devoluciones");
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_return", { p_order: parsed.data.orderId, p_items: items, p_reason: parsed.data.reason });
  if (error) return { status: "error", message: dbMessage(error.message, "No se pudo enviar la solicitud.") };
  revalidatePath("/cuenta/devoluciones");
  return { status: "ok", message: "Recibimos tu solicitud. Te responderemos por aquí." };
}
