import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";

export type ShippingOption = {
  key: string;
  label: string;
  description: string | null;
  priceCents: number;
  currency: string;
  requiresAddress: boolean;
  countries: string[];
  etaMinDays: number | null;
  etaMaxDays: number | null;
  /** false cuando el pedido supera el peso máximo de la opción. */
  available?: boolean;
};
export type PaymentMethod = { key: string; label: string; instructions: string | null; isTestMode: boolean };

/** Opciones de entrega y pago activas. Las define el dueño; aquí no se inventa ninguna tarifa. */
export async function getCheckoutOptions(): Promise<{ shipping: ShippingOption[]; payments: PaymentMethod[] }> {
  "use cache";
  cacheLife("minutes");
  cacheTag("checkout-options");
  const supabase = createPublicClient();
  if (!supabase) return { shipping: [], payments: [] };
  const [ship, pay] = await Promise.all([
    supabase
      .from("shipping_options")
      .select("key, label, description, price_cents, currency, requires_address, countries, eta_min_days, eta_max_days")
      .eq("enabled", true)
      .order("position"),
    supabase
      .from("payment_methods_config")
      .select("key, label, instructions, is_test_mode")
      .eq("enabled", true)
      .eq("is_manual", true)
      .eq("available_online", true)
      .order("key"),
  ]);
  if (ship.error) console.error("[checkout] entregas:", ship.error.message);
  if (pay.error) console.error("[checkout] pagos:", pay.error.message);
  return {
    shipping: (ship.data ?? []).map((s) => ({
      key: s.key,
      label: s.label,
      description: s.description,
      priceCents: Number(s.price_cents),
      currency: s.currency,
      requiresAddress: s.requires_address,
      countries: s.countries,
      etaMinDays: s.eta_min_days,
      etaMaxDays: s.eta_max_days,
    })),
    payments: (pay.data ?? []).map((p) => ({
      key: p.key,
      label: p.label,
      instructions: p.instructions,
      isTestMode: p.is_test_mode,
    })),
  };
}

export const COUNTRY_NAMES: Record<string, string> = {
  PE: "Perú", US: "Estados Unidos", ES: "España", MX: "México", CL: "Chile", CO: "Colombia",
  AR: "Argentina", BO: "Bolivia", EC: "Ecuador", BR: "Brasil", CA: "Canadá", FR: "Francia",
  DE: "Alemania", IT: "Italia", GB: "Reino Unido", JP: "Japón", AU: "Australia",
};
