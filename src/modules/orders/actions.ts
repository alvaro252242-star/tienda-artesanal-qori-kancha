"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { ORDER_NUMBER, normalizeCode } from "./orders";

export type PaymentFormState = { status: "idle" | "ok" | "error"; message?: string };

const paymentSchema = z.object({
  orderId: z.uuid(),
  orderNumber: z.string().regex(ORDER_NUMBER),
  code: z.string().optional(),
  method: z.string().min(1, { error: "Elige el método con el que pagaste" }),
  operationCode: z
    .string()
    .trim()
    .min(4, { error: "Escribe el número de operación de tu comprobante" })
    .max(40)
    .regex(/^[A-Za-z0-9-]+$/, { error: "Usa solo letras, números o guiones" }),
});

export async function reportPayment(_: PaymentFormState, formData: FormData): Promise<PaymentFormState> {
  if (!isSupabaseConfigured) return { status: "error", message: "La tienda todavía no está conectada." };
  const parsed = paymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Datos no válidos" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_order_payment", {
    p_order: parsed.data.orderId,
    p_method: parsed.data.method,
    p_operation_code: parsed.data.operationCode,
    p_code: normalizeCode(parsed.data.code),
  });
  if (error) {
    const known = ["ya no espera pago", "Ya informaste", "ya fue informado", "número de operación", "no disponible", "saldo pendiente"];
    return {
      status: "error",
      message: known.some((k) => error.message.includes(k)) ? error.message : "No pudimos registrar tu pago. Inténtalo de nuevo.",
    };
  }
  revalidatePath(`/pedido/${parsed.data.orderNumber}`);
  return { status: "ok", message: "Recibimos tu información de pago. La verificaremos y te avisaremos." };
}

export type TrackState = { status: "idle" | "error"; message?: string };

export async function trackOrder(_: TrackState, formData: FormData): Promise<TrackState> {
  const number = String(formData.get("number") ?? "").trim().toUpperCase().replace(/^(\d)/, "QK-$1");
  const code = normalizeCode(String(formData.get("code") ?? ""));
  if (!ORDER_NUMBER.test(number) || !code) {
    return { status: "error", message: "Revisa el número de pedido (por ejemplo QK-1001) y el código de 16 caracteres." };
  }
  redirect(`/pedido/${number}?codigo=${code}`);
}
