"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { ensureCart, readCartRef } from "./cart";

export type CartActionState = { status: "idle" | "ok" | "error"; message?: string };

const addSchema = z.object({
  variantId: z.uuid({ error: "Elige una opción" }),
  quantity: z.coerce.number().int().min(1).max(999),
});

function friendly(message: string) {
  if (message.includes("no disponible")) return "Este producto ya no está disponible.";
  if (message.includes("Carrito no válido")) return "Tu carrito venció. Vuelve a intentarlo.";
  return "No pudimos actualizar el carrito. Inténtalo de nuevo.";
}

export async function addToCart(_: CartActionState, formData: FormData): Promise<CartActionState> {
  if (!isSupabaseConfigured) return { status: "error", message: "La tienda todavía no está conectada." };
  const parsed = addSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  const supabase = await createClient();
  let cart = await ensureCart();
  let { error } = await supabase.rpc("add_cart_item", {
    p_cart: cart.id, p_variant: parsed.data.variantId, p_quantity: parsed.data.quantity, p_token: cart.token,
  });
  if (error?.message.includes("Carrito no válido")) {
    cart = await ensureCart();
    ({ error } = await supabase.rpc("add_cart_item", {
      p_cart: cart.id, p_variant: parsed.data.variantId, p_quantity: parsed.data.quantity, p_token: cart.token,
    }));
  }
  if (error) return { status: "error", message: friendly(error.message) };
  revalidatePath("/", "layout");
  return { status: "ok", message: "Agregado al carrito" };
}

const updateSchema = z.object({
  variantId: z.uuid(),
  quantity: z.coerce.number().int().min(0).max(999),
});

export async function updateCartLine(formData: FormData) {
  const parsed = updateSchema.safeParse(Object.fromEntries(formData));
  const cart = await readCartRef();
  if (!parsed.success || !cart) return;
  const supabase = await createClient();
  await supabase.rpc("set_cart_item", {
    p_cart: cart.id, p_variant: parsed.data.variantId, p_quantity: parsed.data.quantity, p_token: cart.token,
  });
  revalidatePath("/", "layout");
}
