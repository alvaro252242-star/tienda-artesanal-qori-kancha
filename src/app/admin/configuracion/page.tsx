import type { Metadata } from "next";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { PaymentMethodForm, ShippingDefaultsForm, ShippingForm, StoreSettingsForm } from "@/modules/admin/settings/forms";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Pagos y entregas", robots: { index: false } };

async function Settings() {
  const me = await requirePermission("settings.manage", "/admin/configuracion");
  const supabase = await createClient();
  const [methods, shipping, store] = await Promise.all([
    supabase.from("payment_methods_config").select("key, label, enabled, is_test_mode, instructions").in("key", ["yape", "plin", "transfer"]).order("key", { ascending: false }),
    supabase.from("shipping_options").select("*").order("position"),
    supabase.from("store_settings").select("*").eq("id", true).single(),
  ]);
  const s = store.data;
  const social = (s?.social_links ?? {}) as Record<string, string>;
  return (
    <AdminShell me={me}>
      <AdminTitle title="Pagos y entregas" subtitle="Lo que configures aquí aparece al instante en el checkout." />
      <section>
        <h2 className="font-display text-3xl">Métodos de pago</h2>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          El cliente paga por su cuenta e informa el número de operación. Tú lo verificas en “Pagos por verificar”;
          recién ahí el pedido queda pagado y se descuenta el stock. El pago con tarjeta en línea se conecta cuando tengas cuenta en una pasarela.
        </p>
        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          {(methods.data ?? []).map((m) => (
            <PaymentMethodForm key={m.key} m={{ key: m.key, label: m.label, enabled: m.enabled, isTestMode: m.is_test_mode, instructions: m.instructions }} />
          ))}
        </div>
      </section>
      <section className="mt-16">
        <h2 className="font-display text-3xl">Opciones de entrega</h2>
        <p className="mt-2 max-w-2xl text-sm text-ink-muted">
          Ponle el precio real de cada zona. El precio cubre el primer kilo y suma cada kilo adicional o fracción, según el peso de cada
          producto. Los países van con código de 2 letras (PE, US, ES…).
        </p>
        <div className="mt-6">
          <ShippingDefaultsForm defaultWeightG={s?.default_item_weight_g ?? 500} usdRate={s?.usd_rate == null ? null : Number(s.usd_rate)} rateUpdatedAt={s?.usd_rate_updated_at ?? null} />
        </div>
        <div className="mt-6 space-y-4">
          {(shipping.data ?? []).map((o) => (
            <ShippingForm key={o.key} s={{ key: o.key, label: o.label, description: o.description, priceCents: Number(o.price_cents),
              requiresAddress: o.requires_address, countries: o.countries, enabled: o.enabled, position: o.position,
              perKgCents: Number(o.price_per_kg_cents ?? 0), freeOverCents: o.free_over_cents == null ? null : Number(o.free_over_cents),
              maxWeightG: o.max_weight_g, etaMin: o.eta_min_days, etaMax: o.eta_max_days, carrier: o.carrier }} />
          ))}
          <details>
            <summary className="cursor-pointer text-sm text-brown">+ Agregar opción de entrega</summary>
            <div className="mt-4"><ShippingForm /></div>
          </details>
        </div>
      </section>
      <section className="mt-16 max-w-3xl">
        <h2 className="font-display text-3xl">Datos de la tienda</h2>
        <div className="mt-6">
          <StoreSettingsForm v={{
            contactEmail: s?.contact_email ?? "", contactPhone: s?.contact_phone ?? "", whatsapp: s?.whatsapp ?? "",
            address: s?.address ?? "", instagram: social.instagram ?? "", facebook: social.facebook ?? "", tiktok: social.tiktok ?? "",
          }} />
        </div>
      </section>
    </AdminShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Settings /></Suspense>;
}
