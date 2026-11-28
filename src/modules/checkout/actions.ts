"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { readCartRef } from "@/modules/cart/cart";

export type CheckoutState = {
  status: "idle" | "error";
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

const schema = z
  .object({
    email: z.email({ error: "Escribe un correo válido" }).max(254),
    fullName: z.string().trim().min(2, { error: "Escribe tu nombre completo" }).max(120),
    phone: z
      .string()
      .trim()
      .max(20)
      .regex(/^(\+?[0-9 ()-]{6,20})?$/, { error: "Teléfono no válido" })
      .optional(),
    shipping: z.string().min(1, { error: "Elige cómo recibir tu pedido" }),
    payment: z.string().min(1, { error: "Elige un método de pago" }),
    recipient: z.string().trim().max(120).optional(),
    line1: z.string().trim().max(200).optional(),
    line2: z.string().trim().max(200).optional(),
    city: z.string().trim().max(120).optional(),
    region: z.string().trim().max(120).optional(),
    postalCode: z.string().trim().max(20).optional(),
    country: z.string().trim().max(2).optional(),
    reference: z.string().trim().max(300).optional(),
    note: z.string().trim().max(1000).optional(),
    requiresAddress: z.enum(["true", "false"]),
    accept: z.literal("on", { error: "Debes aceptar las condiciones de compra" }),
  })
  .superRefine((d, ctx) => {
    if (d.requiresAddress !== "true") return;
    for (const [k, label] of [["recipient", "Quién recibe"], ["line1", "Dirección"], ["city", "Ciudad"], ["country", "País"]] as const) {
      if (!d[k]) ctx.addIssue({ code: "custom", path: [k], message: `Completa: ${label}` });
    }
  });

function translate(message: string) {
  if (message.includes("stock suficiente")) return message.replace(/^.*?(Ya no hay)/, "$1") + ". Ajusta tu carrito.";
  const known = [
    "El carrito está vacío", "Correo no válido", "Teléfono no válido", "Opción de entrega no disponible",
    "Completa la dirección de entrega", "No enviamos a ese país", "Método de pago no disponible",
    "ya no está disponible", "cantidad mínima", "varios pedidos sin pagar",
  ];
  if (known.some((k) => message.includes(k))) return message;
  if (message.includes("Carrito no válido")) return "Tu carrito venció. Vuelve a agregar los productos.";
  return "No pudimos crear tu pedido. Inténtalo de nuevo en unos minutos.";
}

export async function placeOrder(_: CheckoutState, formData: FormData): Promise<CheckoutState> {
  if (!isSupabaseConfigured) return { status: "error", message: "La tienda todavía no está conectada." };
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { status: "error", message: "Revisa los datos marcados.", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  }
  const cart = await readCartRef();
  if (!cart) return { status: "error", message: "Tu carrito está vacío." };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("place_order", {
    p_cart: cart.id,
    p_token: cart.token,
    p_email: d.email,
    p_full_name: d.fullName,
    p_phone: d.phone || null,
    p_shipping_option: d.shipping,
    p_address:
      d.requiresAddress === "true"
        ? {
            recipient: d.recipient, line1: d.line1, line2: d.line2, city: d.city, region: d.region,
            postal_code: d.postalCode, country: d.country, reference: d.reference,
          }
        : null,
    p_payment_method: d.payment,
    p_note: d.note || null,
  });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return { status: "error", message: translate(error?.message ?? "") };

  // El código también queda en una cookie privada para volver al pedido desde este navegador.
  (await cookies()).set(`qk_pedido_${row.order_number}`, row.access_code, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/pedido",
    maxAge: 60 * 60 * 24 * 90,
  });
  redirect(`/pedido/${row.order_number}?codigo=${row.access_code}&nuevo=1`);
}
