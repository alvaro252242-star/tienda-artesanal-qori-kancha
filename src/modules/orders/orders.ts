import "server-only";
import { cookies } from "next/headers";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type OrderStatus =
  | "pending_payment" | "paid" | "preparing" | "shipped" | "in_transit" | "delivered" | "cancelled" | "refunded";

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  channel: "online" | "pos" | "custom";
  currency: string;
  subtotal_cents: number;
  shipping_cents: number;
  discount_cents: number;
  total_cents: number;
  paid_cents: number;
  is_test: boolean;
  created_at: string;
  contact: { email?: string; full_name?: string; phone?: string } | null;
  shipping_address: Record<string, string> | null;
  customer_note: string | null;
  shipping: { key: string; label: string; description: string | null; eta_min_days?: number | null; eta_max_days?: number | null } | null;
  shipment?: { carrier: string; tracking_number: string | null; tracking_url: string | null; shipped_at: string } | null;
  items: { name: string; sku: string; quantity: number; unit_price_cents: number; product_slug: string | null }[];
  history: { status: OrderStatus; at: string }[];
  payments: {
    method: string; amount_cents: number; status: "pending" | "pending_verification" | "approved" | "rejected" | "refunded";
    operation_code: string | null; rejection_reason: string | null; created_at: string;
  }[];
  payment_methods: { key: string; label: string; instructions: string | null }[];
};

export const ORDER_NUMBER = /^QK-\d{3,10}$/;
export const ACCESS_CODE = /^[0-9A-F]{16}$/;

export function normalizeCode(code: string | null | undefined) {
  const c = (code ?? "").replace(/[^0-9a-fA-F]/g, "").toUpperCase();
  return ACCESS_CODE.test(c) ? c : null;
}

/** Código guardado en la cookie de este navegador para el pedido (si lo creó aquí). */
export async function savedOrderCode(number: string) {
  return normalizeCode((await cookies()).get(`qk_pedido_${number}`)?.value);
}

/**
 * Seguimiento del pedido. La base decide si quien pregunta puede verlo:
 * su cliente con sesión, quien tiene el código de seguimiento, o personal con permiso.
 */
export async function getOrderSummary(number: string, code: string | null): Promise<OrderSummary | null> {
  if (!isSupabaseConfigured || !ORDER_NUMBER.test(number)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_order_summary", { p_number: number, p_code: code });
  if (error) console.error("[pedidos] seguimiento:", error.message);
  return (data as OrderSummary | null) ?? null;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: "Esperando pago",
  paid: "Pago confirmado",
  preparing: "En preparación",
  shipped: "Enviado",
  in_transit: "En camino",
  delivered: "Entregado",
  cancelled: "Cancelado",
  refunded: "Reembolsado",
};

export const PAYMENT_STATUS_LABEL = {
  pending: "Pendiente",
  pending_verification: "En verificación",
  approved: "Aprobado",
  rejected: "Rechazado",
  refunded: "Reembolsado",
} as const;
