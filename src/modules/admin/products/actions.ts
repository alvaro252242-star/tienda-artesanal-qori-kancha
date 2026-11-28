"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { type ActionState, dbMessage, parseMoney, slugify } from "../utils";

function refreshCatalog(productId?: string) {
  updateTag("products");
  if (productId) revalidatePath(`/admin/productos/${productId}`);
  revalidatePath("/admin/productos");
}

const productSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(2, { error: "Escribe el nombre" }).max(200),
  slug: z.string().trim().max(80).optional(),
  categoryId: z.uuid({ error: "Elige una categoría" }),
  productType: z.enum(["stock", "unique", "made_to_order"]),
  description: z.string().trim().max(10000).optional(),
  materials: z.string().trim().max(500).optional(),
  origin: z.string().trim().max(200).optional(),
  careInstructions: z.string().trim().max(2000).optional(),
  productionDays: z.union([z.literal(""), z.coerce.number().int().min(0).max(365)]).optional(),
  minOrderQty: z.coerce.number().int().min(1).max(100000),
  isCustomizable: z.literal("on").optional(),
  featured: z.literal("on").optional(),
  isListed: z.literal("on").optional(),
  isNewUntil: z.union([z.literal(""), z.iso.date()]).optional(),
  seoTitle: z.string().trim().max(70).optional(),
  seoDescription: z.string().trim().max(170).optional(),
  // Solo al crear: primera variante
  price: z.string().optional(),
  sku: z.string().trim().max(64).optional(),
});

export async function saveProduct(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("catalog.manage", "/admin/productos");
  const parsed = productSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  const d = parsed.data;
  const slug = slugify(d.slug || d.name);
  if (!slug) return { status: "error", message: "La dirección web (slug) no es válida" };
  const row = {
    name: d.name,
    slug,
    category_id: d.categoryId,
    product_type: d.productType,
    description: d.description || null,
    materials: d.materials ? d.materials.split(",").map((m) => m.trim()).filter(Boolean).slice(0, 30) : [],
    origin: d.origin || null,
    care_instructions: d.careInstructions || null,
    production_days: d.productionDays === "" || d.productionDays == null ? null : d.productionDays,
    min_order_qty: d.minOrderQty,
    is_customizable: d.isCustomizable === "on",
    featured: d.featured === "on",
    is_listed: d.isListed === "on",
    is_new_until: d.isNewUntil || null,
    seo_title: d.seoTitle || null,
    seo_description: d.seoDescription || null,
  };
  const supabase = await createClient();

  if (d.id) {
    const { error } = await supabase.from("products").update(row).eq("id", d.id);
    if (error) return { status: "error", message: dbMessage(error.message) };
    refreshCatalog(d.id);
    return { status: "ok", message: "Cambios guardados" };
  }

  const priceCents = parseMoney(d.price);
  if (priceCents == null) return { status: "error", message: "Escribe un precio válido, por ejemplo 120.00" };
  const sku = (d.sku || `QK-${slug}`).toUpperCase().replace(/[^A-Z0-9._-]/g, "-").slice(0, 64);
  const { data: product, error } = await supabase.from("products").insert({ ...row, status: "draft" }).select("id").single();
  if (error || !product) return { status: "error", message: dbMessage(error?.message) };
  const { error: vErr } = await supabase
    .from("product_variants")
    .insert({ product_id: product.id, sku, price_cents: priceCents, is_default: true });
  if (vErr) {
    await supabase.from("products").delete().eq("id", product.id); // sin variante no sirve: se deshace
    return { status: "error", message: dbMessage(vErr.message) };
  }
  refreshCatalog();
  redirect(`/admin/productos/${product.id}?creado=1`);
}

export async function setProductStatus(formData: FormData) {
  const status = String(formData.get("status"));
  const id = String(formData.get("id"));
  if (!["draft", "published", "archived"].includes(status) || !z.uuid().safeParse(id).success) return;
  await requirePermission(status === "published" ? "catalog.publish" : "catalog.manage", "/admin/productos");
  const supabase = await createClient();
  await supabase
    .from("products")
    .update({ status, ...(status === "published" ? { published_at: new Date().toISOString() } : {}) })
    .eq("id", id);
  refreshCatalog(id);
}

const variantSchema = z.object({
  productId: z.uuid(),
  id: z.uuid().optional(),
  title: z.string().trim().max(120).optional(),
  sku: z.string().trim().regex(/^[A-Za-z0-9._-]{2,64}$/, { error: "SKU: 2 a 64 letras, números, punto, guion" }),
  price: z.string(),
  compareAt: z.string().optional(),
  cost: z.string().optional(),
  options: z.string().trim().max(500).optional(), // "color: Rojo; talla: M"
  weightG: z.union([z.literal(""), z.coerce.number().int().min(0).max(1_000_000)]).optional(),
  isActive: z.literal("on").optional(),
  isDefault: z.literal("on").optional(),
  minStock: z.union([z.literal(""), z.coerce.number().int().min(0).max(100000)]).optional(),
});

function parseOptions(text?: string) {
  const out: Record<string, string> = {};
  for (const part of (text ?? "").split(/[;\n]/)) {
    const [k, ...rest] = part.split(":");
    const key = slugify(k ?? "").replace(/-/g, "_");
    const value = rest.join(":").trim();
    if (key && value) out[key] = value.slice(0, 80);
  }
  return out;
}

export async function saveVariant(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("catalog.manage", "/admin/productos");
  const parsed = variantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  const d = parsed.data;
  const price = parseMoney(d.price);
  if (price == null) return { status: "error", message: "Precio no válido" };
  const compareAt = d.compareAt ? parseMoney(d.compareAt) : null;
  if (d.compareAt && compareAt == null) return { status: "error", message: "Precio anterior no válido" };
  if (compareAt != null && compareAt <= price) return { status: "error", message: "El precio anterior debe ser mayor que el precio actual" };
  const cost = d.cost ? parseMoney(d.cost) : null;
  if (d.cost && cost == null) return { status: "error", message: "Costo no válido" };

  const supabase = await createClient();
  const row = {
    product_id: d.productId,
    title: d.title || null,
    sku: d.sku.toUpperCase(),
    price_cents: price,
    compare_at_cents: compareAt,
    option_values: parseOptions(d.options),
    weight_g: d.weightG === "" || d.weightG == null ? null : d.weightG,
    is_active: d.id ? d.isActive === "on" : true,
    min_stock: d.minStock === "" || d.minStock == null ? 0 : d.minStock,
  };
  let variantId = d.id;
  if (d.id) {
    const { error } = await supabase.from("product_variants").update(row).eq("id", d.id);
    if (error) return { status: "error", message: dbMessage(error.message) };
  } else {
    const { data, error } = await supabase.from("product_variants").insert(row).select("id").single();
    if (error || !data) return { status: "error", message: dbMessage(error?.message) };
    variantId = data.id;
  }
  if (d.isDefault === "on" && variantId) {
    await supabase.from("product_variants").update({ is_default: false }).eq("product_id", d.productId).neq("id", variantId);
    await supabase.from("product_variants").update({ is_default: true }).eq("id", variantId);
  }
  if (cost != null && variantId) {
    const { error } = await supabase.from("product_variant_costs").upsert({ variant_id: variantId, cost_cents: cost });
    if (error) return { status: "error", message: "Variante guardada, pero no se pudo guardar el costo." };
  }
  refreshCatalog(d.productId);
  return { status: "ok", message: d.id ? "Variante actualizada" : "Variante agregada" };
}

const stockSchema = z.object({
  productId: z.uuid(),
  variantId: z.uuid({ error: "Elige la variante" }),
  locationId: z.uuid(),
  direction: z.enum(["in", "out"]),
  quantity: z.coerce.number().int().min(1, { error: "La cantidad debe ser al menos 1" }).max(100000),
  type: z.enum(["purchase", "adjustment", "return", "count_correction"]),
  reason: z.string().trim().min(3, { error: "Indica el motivo" }).max(300),
});

export async function moveStock(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("inventory.adjust", "/admin/productos");
  const parsed = stockSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Revisa los datos" };
  const d = parsed.data;
  if (d.direction === "out" && d.type === "purchase") return { status: "error", message: "Una salida no puede ser 'compra'. Usa ajuste." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("register_inventory_movement", {
    p_variant: d.variantId,
    p_location: d.locationId,
    p_quantity: d.direction === "in" ? d.quantity : -d.quantity,
    p_type: d.type,
    p_reason: d.reason,
  });
  if (error) return { status: "error", message: dbMessage(error.message) };
  refreshCatalog(d.productId);
  return { status: "ok", message: "Stock actualizado" };
}

export async function saveAttributes(_: ActionState, formData: FormData): Promise<ActionState> {
  await requirePermission("catalog.manage", "/admin/productos");
  const productId = String(formData.get("productId"));
  if (!z.uuid().safeParse(productId).success) return { status: "error", message: "Producto no válido" };
  const supabase = await createClient();
  const { data: product } = await supabase.from("products").select("category_id").eq("id", productId).single();
  if (!product) return { status: "error", message: "Producto no encontrado" };
  const { data: defs } = await supabase.rpc("category_attribute_tree", { p_category: product.category_id });
  type Def = { attribute_id: string; key: string; label: string; type: string; options: string[]; scope: string; is_required: boolean };
  const upserts: Record<string, unknown>[] = [];
  const deletes: string[] = [];
  for (const def of ((defs ?? []) as Def[]).filter((x) => x.scope === "product")) {
    const name = `attr_${def.key}`;
    const raw = def.type === "multiselect" ? formData.getAll(name).map(String).filter(Boolean) : String(formData.get(name) ?? "").trim();
    const empty = Array.isArray(raw) ? raw.length === 0 : raw === "";
    if (empty) {
      if (def.is_required) return { status: "error", message: `Completa: ${def.label}` };
      deletes.push(def.attribute_id);
      continue;
    }
    const base = { product_id: productId, attribute_id: def.attribute_id, value_text: null, value_number: null, value_bool: null, value_json: null };
    if (def.type === "number" || def.type === "measure") {
      const n = Number(String(raw).replace(",", "."));
      if (!Number.isFinite(n)) return { status: "error", message: `${def.label}: escribe un número` };
      upserts.push({ ...base, value_number: n });
    } else if (def.type === "boolean") upserts.push({ ...base, value_bool: raw === "true" });
    else if (def.type === "multiselect") upserts.push({ ...base, value_json: raw });
    else upserts.push({ ...base, value_text: String(raw).slice(0, 2000) });
  }
  if (deletes.length) await supabase.from("product_attribute_values").delete().eq("product_id", productId).in("attribute_id", deletes);
  if (upserts.length) {
    const { error } = await supabase.from("product_attribute_values").upsert(upserts);
    if (error) return { status: "error", message: dbMessage(error.message, "Algún valor no es válido para su atributo.") };
  }
  refreshCatalog(productId);
  return { status: "ok", message: "Características guardadas" };
}

export async function updateImage(formData: FormData) {
  await requirePermission("catalog.manage", "/admin/productos");
  const id = String(formData.get("id"));
  const productId = String(formData.get("productId"));
  const op = String(formData.get("op"));
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(productId).success) return;
  const supabase = await createClient();
  if (op === "delete") {
    const { data: img } = await supabase.from("product_images").select("storage_bucket, storage_path, kind").eq("id", id).single();
    if (img && img.kind !== "original") {
      await supabase.from("product_images").delete().eq("id", id);
      await supabase.storage.from(img.storage_bucket).remove([img.storage_path]);
    }
  } else if (op === "up" || op === "down") {
    const { data: imgs } = await supabase.from("product_images").select("id, position").eq("product_id", productId)
      .eq("kind", "catalog").order("position").order("created_at");
    const list = imgs ?? [];
    const i = list.findIndex((x) => x.id === id);
    const j = op === "up" ? i - 1 : i + 1;
    if (i >= 0 && j >= 0 && j < list.length) {
      [list[i], list[j]] = [list[j], list[i]];
      await Promise.all(list.map((x, k) => supabase.from("product_images").update({ position: k }).eq("id", x.id)));
    }
  } else if (op === "alt") {
    await supabase.from("product_images").update({ alt: String(formData.get("alt") ?? "").slice(0, 200) || null }).eq("id", id);
  }
  refreshCatalog(productId);
}

/** Registra y aprueba una foto ya subida por el navegador al bucket "catalog". */
export async function registerImage(productId: string, path: string, size: { width: number; height: number }, alt: string) {
  const me = await requirePermission("catalog.upload", "/admin/productos");
  if (!z.uuid().safeParse(productId).success || !path.startsWith(`products/${productId}/`)) {
    return { ok: false, message: "Ruta de imagen no válida" };
  }
  const supabase = await createClient();
  const { count } = await supabase.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", productId);
  const { data, error } = await supabase
    .from("product_images")
    .insert({
      product_id: productId, kind: "catalog", storage_bucket: "catalog", storage_path: path,
      alt: alt.slice(0, 200) || null, position: count ?? 0, width: size.width || null, height: size.height || null,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: dbMessage(error?.message, "No se pudo registrar la foto") };
  // Foto real subida por el dueño: queda aprobada por él (las imágenes IA pasan por otro flujo, Fase 8).
  await supabase.from("product_images").update({ approved_by: me.userId, approved_at: new Date().toISOString() }).eq("id", data.id);
  refreshCatalog(productId);
  return { ok: true };
}
