"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage, parseMoney, slugify } from "../utils";

function refresh() {
  updateTag("checkout-options");
  revalidatePath("/admin/configuracion");
}

export async function savePaymentMethod(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("settings.manage", "/admin/configuracion");
  const parsed = z.object({
    key: z.enum(["yape", "plin", "transfer"]),
    enabled: z.literal("on").optional(),
    testMode: z.literal("on").optional(),
    instructions: z.string().trim().max(1000).optional(),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Datos no válidos" };
  const d = parsed.data;
  if (d.enabled === "on" && !d.instructions) {
    return { status: "error", message: "Escribe las instrucciones (número, titular o cuenta) antes de activarlo" };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("payment_methods_config")
    .update({ enabled: d.enabled === "on", is_test_mode: d.testMode === "on", instructions: d.instructions || null })
    .eq("key", d.key);
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh();
  return { status: "ok", message: "Guardado" };
}

const shippingSchema = z.object({
  key: z.string().optional(),
  label: z.string().trim().min(2, { error: "Escribe el nombre" }).max(80),
  description: z.string().trim().max(500).optional(),
  price: z.string(),
  requiresAddress: z.literal("on").optional(),
  countries: z.string().trim().max(200),
  enabled: z.literal("on").optional(),
  position: z.coerce.number().int().min(0).max(999).optional(),
});

export async function saveShippingOption(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("settings.manage", "/admin/configuracion");
  const parsed = shippingSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  const d = parsed.data;
  const price = parseMoney(d.price || "0");
  if (price == null) return { status: "error", message: "Precio no válido" };
  const countries = d.countries.toUpperCase().split(/[\s,]+/).filter((c) => /^[A-Z]{2}$/.test(c));
  if (countries.length === 0) return { status: "error", message: "Indica al menos un país (código de 2 letras, por ejemplo PE)" };
  const key = d.key || slugify(d.label).replace(/-/g, "_").slice(0, 40);
  const supabase = await createClient();
  const { error } = await supabase.from("shipping_options").upsert({
    key, label: d.label, description: d.description || null, price_cents: price,
    requires_address: d.requiresAddress === "on", countries, enabled: d.enabled === "on", position: d.position ?? 0,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refresh();
  return { status: "ok", message: "Guardado" };
}

export async function saveStoreSettings(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("settings.manage", "/admin/configuracion");
  const parsed = z.object({
    contactEmail: z.union([z.literal(""), z.email({ error: "Correo no válido" })]),
    contactPhone: z.string().trim().max(30),
    whatsapp: z.string().trim().max(30).regex(/^[+\d\s()-]*$/, { error: "WhatsApp: solo números" }),
    address: z.string().trim().max(300),
    instagram: z.string().trim().max(200),
    facebook: z.string().trim().max(200),
    tiktok: z.string().trim().max(200),
  }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  const d = parsed.data;
  const me = await requirePermission("settings.manage", "/admin/configuracion");
  const supabase = await createClient();
  const { error } = await supabase.from("store_settings").update({
    contact_email: d.contactEmail || null, contact_phone: d.contactPhone || null, whatsapp: d.whatsapp || null,
    address: d.address || null,
    social_links: Object.fromEntries(Object.entries({ instagram: d.instagram, facebook: d.facebook, tiktok: d.tiktok }).filter(([, v]) => v)),
    updated_by: me.userId,
  }).eq("id", true);
  if (error) return { status: "error", message: dbMessage(error.message) };
  updateTag("store-settings");
  revalidatePath("/admin/configuracion");
  return { status: "ok", message: "Datos de la tienda guardados" };
}
