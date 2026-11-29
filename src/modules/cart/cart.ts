import "server-only";
import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { catalogImageUrl } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";

/**
 * Carrito por cookie: "<id>.<token>". El token solo lo conoce el navegador del comprador;
 * la base guarda su hash. La cookie es httpOnly, así que ningún script de la página la lee.
 */
const COOKIE = "qk_carrito";
const MAX_AGE = 60 * 60 * 24 * 30;

export type CartRef = { id: string; token: string };

export async function readCartRef(): Promise<CartRef | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [id, token] = raw.split(".");
  if (!/^[0-9a-f-]{36}$/.test(id ?? "") || !/^[0-9a-f]{48}$/.test(token ?? "")) return null;
  return { id, token };
}

export async function writeCartRef(ref: CartRef) {
  (await cookies()).set(COOKIE, `${ref.id}.${ref.token}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearCartRef() {
  (await cookies()).delete(COOKIE);
}

/** Devuelve el carrito actual o crea uno nuevo (solo desde Server Actions). */
export async function ensureCart(): Promise<CartRef> {
  const existing = await readCartRef();
  const supabase = await createClient();
  if (existing) {
    // ¿Sigue vigente? get_cart devuelve vacío tanto para carrito vacío como inválido,
    // así que lo comprobamos con una operación neutra.
    const { error } = await supabase.rpc("release_cart", { p_cart: existing.id, p_token: existing.token });
    if (!error) return existing;
  }
  const { data, error } = await supabase.rpc("create_guest_cart", { p_currency: "PEN" });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) throw new Error("No pudimos crear el carrito");
  const ref = { id: row.cart_id as string, token: row.cart_token as string };
  await writeCartRef(ref);
  return ref;
}

export type CartLine = {
  itemId: string;
  variantId: string;
  productSlug: string;
  productName: string;
  variantTitle: string | null;
  sku: string;
  productType: string;
  unitPriceCents: number;
  currency: string;
  quantity: number;
  minOrderQty: number;
  available: number | null;
  isPurchasable: boolean;
  imageUrl: string | null;
};

export type Cart = { lines: CartLine[]; subtotalCents: number; currency: string; count: number; problems: string[] };

export async function getCart(): Promise<Cart> {
  const empty: Cart = { lines: [], subtotalCents: 0, currency: "PEN", count: 0, problems: [] };
  if (!isSupabaseConfigured) return empty;
  const ref = await readCartRef();
  if (!ref) return empty;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_cart", { p_cart: ref.id, p_token: ref.token });
  if (error || !data) return empty;
  type Row = {
    item_id: string; variant_id: string; product_slug: string; product_name: string; variant_title: string | null;
    sku: string; product_type: string; unit_price_cents: number; currency: string; quantity: number;
    min_order_qty: number; available: number | null; is_purchasable: boolean; image_path: string | null;
  };
  const lines = (data as Row[]).map((r) => ({
    itemId: r.item_id,
    variantId: r.variant_id,
    productSlug: r.product_slug,
    productName: r.product_name,
    variantTitle: r.variant_title,
    sku: r.sku,
    productType: r.product_type,
    unitPriceCents: Number(r.unit_price_cents),
    currency: r.currency,
    quantity: r.quantity,
    minOrderQty: r.min_order_qty,
    available: r.available,
    isPurchasable: r.is_purchasable,
    imageUrl: catalogImageUrl(r.image_path),
  }));
  const problems: string[] = [];
  for (const l of lines) {
    if (!l.isPurchasable) problems.push(`"${l.productName}" ya no está disponible. Quítalo para continuar.`);
    else if (l.available != null && l.quantity > l.available)
      problems.push(
        l.available > 0
          ? `Solo quedan ${l.available} unidades de "${l.productName}".`
          : `"${l.productName}" está agotado por ahora.`,
      );
    else if (l.quantity < l.minOrderQty) problems.push(`"${l.productName}" se vende desde ${l.minOrderQty} unidades.`);
  }
  return {
    lines,
    subtotalCents: lines.reduce((s, l) => s + l.unitPriceCents * l.quantity, 0),
    currency: lines[0]?.currency ?? "PEN",
    count: lines.reduce((s, l) => s + l.quantity, 0),
    problems,
  };
}

export type ShippingQuote = { key: string; priceCents: number; available: boolean; weightG: number };

/** Precio real de cada opción de entrega para este carrito (calculado en la base por peso). */
export async function getShippingQuotes(): Promise<ShippingQuote[]> {
  if (!isSupabaseConfigured) return [];
  const ref = await readCartRef();
  if (!ref) return [];
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("shipping_quote", { p_cart: ref.id, p_token: ref.token });
  if (error) {
    console.error("[checkout] cotización:", error.message);
    return [];
  }
  return ((data ?? []) as { key: string; price_cents: number; available: boolean; weight_g: number }[]).map((q) => ({
    key: q.key, priceCents: Number(q.price_cents), available: q.available, weightG: q.weight_g,
  }));
}
