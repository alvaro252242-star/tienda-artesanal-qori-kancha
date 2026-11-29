import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "@/modules/admin/pos/print-button";
import { COUNTRY_NAMES } from "@/modules/checkout/options";

export const metadata: Metadata = { title: "Declaración de contenido", robots: { index: false } };

type Line = { description: string; materials: string | null; hs_code: string | null; quantity: number; unit_value_cents: number; weight_g: number };

/**
 * Declaración de contenido (proforma) para envíos internacionales, con los datos reales del pedido.
 * Si el pedido ya se despachó, usa la copia guardada en el despacho; si no, la arma con los datos actuales.
 */
async function Customs({ params }: { params: PageProps<"/admin/pedidos/[numero]/aduana">["params"] }) {
  const { numero } = await params;
  const number = decodeURIComponent(numero).toUpperCase();
  await requirePermission("orders.view", `/admin/pedidos/${number}/aduana`);
  const supabase = await createClient();
  const [{ data: o }, { data: store }] = await Promise.all([
    supabase.from("orders")
      .select(`number, currency, subtotal_cents, discount_cents, shipping_cents, created_at, shipping_address, contact, shipping_weight_g,
        items:order_items(product_name, quantity, unit_price_cents, created_at,
          variant:product_variants(weight_g), product:products(materials, category:categories(hs_code))),
        shipment:shipments(carrier, tracking_number, packages, weight_g, customs, shipped_at)`)
      .eq("number", number).maybeSingle(),
    supabase.from("store_settings").select("store_name, legal_name, tax_id, address, contact_phone, contact_email, default_item_weight_g").eq("id", true).single(),
  ]);
  if (!o) notFound();
  const address = o.shipping_address as Record<string, string> | null;
  if (!address || address.country === "PE") notFound();
  const contact = (o.contact ?? {}) as { email?: string; phone?: string };
  const shipment = (Array.isArray(o.shipment) ? o.shipment[0] : o.shipment) as
    { carrier: string; tracking_number: string | null; packages: number; weight_g: number | null; customs: { items: Line[]; declared_value_cents: number } | null; shipped_at: string } | null;
  const defaultWeight = store?.default_item_weight_g ?? 500;
  type Item = { product_name: string; quantity: number; unit_price_cents: number; created_at: string;
    variant: { weight_g: number | null } | null; product: { materials: string | null; category: { hs_code: string | null } | null } | null };
  const lines: Line[] = shipment?.customs?.items ?? ((o.items ?? []) as unknown as Item[])
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((it) => ({
      description: it.product_name, materials: it.product?.materials ?? null, hs_code: it.product?.category?.hs_code ?? null,
      quantity: it.quantity, unit_value_cents: Number(it.unit_price_cents), weight_g: (it.variant?.weight_g ?? defaultWeight) * it.quantity,
    }));
  const declared = shipment?.customs?.declared_value_cents ?? Number(o.subtotal_cents) - Number(o.discount_cents ?? 0);
  const totalWeight = lines.reduce((s, l) => s + l.weight_g, 0);

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10 text-sm print:max-w-none print:p-0">
      <div className="mb-6 flex justify-between gap-4 print:hidden">
        <Link href={`/admin/pedidos/${o.number}`} className="text-brown">← Pedido {o.number}</Link>
        <PrintButton />
      </div>
      <h1 className="font-display text-3xl">Declaración de contenido · Commercial invoice</h1>
      <p className="mt-1 text-ink-muted">Pedido {o.number} · {formatDate(o.created_at)}{shipment ? ` · ${shipment.carrier}${shipment.tracking_number ? ` ${shipment.tracking_number}` : ""}` : ""}</p>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <section>
          <h2 className="eyebrow">Remitente · Sender</h2>
          <p className="mt-2">{store?.legal_name || store?.store_name}</p>
          {store?.tax_id && <p>RUC {store.tax_id}</p>}
          {store?.address && <p>{store.address}</p>}
          <p>Perú · Peru</p>
          {store?.contact_phone && <p>{store.contact_phone}</p>}
          {store?.contact_email && <p>{store.contact_email}</p>}
        </section>
        <section>
          <h2 className="eyebrow">Destinatario · Recipient</h2>
          <p className="mt-2">{address.recipient}</p>
          <p>{[address.line1, address.line2].filter(Boolean).join(", ")}</p>
          <p>{[address.city, address.region, address.postal_code].filter(Boolean).join(", ")}</p>
          <p>{COUNTRY_NAMES[address.country] ?? address.country}</p>
          {contact.phone && <p>{contact.phone}</p>}
          {contact.email && <p>{contact.email}</p>}
        </section>
      </div>

      <table className="mt-8 w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-ink text-xs">
            <th className="py-2 pr-2 font-medium">Descripción · Description</th>
            <th className="py-2 pr-2 font-medium">Partida · HS</th>
            <th className="py-2 pr-2 text-right font-medium">Cant.</th>
            <th className="py-2 pr-2 text-right font-medium">Valor unit.</th>
            <th className="py-2 pr-2 text-right font-medium">Peso</th>
            <th className="py-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i} className="border-b border-beige align-top">
              <td className="py-2 pr-2">{l.description}{l.materials ? <span className="block text-xs text-ink-muted">{l.materials}. Hecho a mano en Perú.</span> : <span className="block text-xs text-ink-muted">Hecho a mano en Perú.</span>}</td>
              <td className="py-2 pr-2">{l.hs_code ?? "—"}</td>
              <td className="py-2 pr-2 text-right">{l.quantity}</td>
              <td className="py-2 pr-2 text-right">{formatMoney(l.unit_value_cents, o.currency)}</td>
              <td className="py-2 pr-2 text-right">{(l.weight_g / 1000).toFixed(2)} kg</td>
              <td className="py-2 text-right">{formatMoney(l.unit_value_cents * l.quantity, o.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-4 ml-auto max-w-xs space-y-1">
        <div className="flex justify-between"><dt>Valor declarado · Declared value</dt><dd>{formatMoney(declared, o.currency)}</dd></div>
        <div className="flex justify-between"><dt>Peso neto · Net weight</dt><dd>{(totalWeight / 1000).toFixed(2)} kg</dd></div>
        {shipment?.weight_g && <div className="flex justify-between"><dt>Peso bruto · Gross weight</dt><dd>{(shipment.weight_g / 1000).toFixed(2)} kg</dd></div>}
        {shipment && <div className="flex justify-between"><dt>Bultos · Packages</dt><dd>{shipment.packages}</dd></div>}
      </dl>
      <p className="mt-6">Tipo de envío: mercancía (venta) · Type: merchandise (sale). País de origen · Country of origin: Perú.</p>
      <p className="mt-10 border-t border-ink pt-2 text-xs text-ink-muted">Declaro que los datos de este documento son correctos. · I declare that the information is true and correct.</p>
      {lines.some((l) => !l.hs_code) && (
        <p className="mt-6 text-xs text-status-warn print:hidden">Algunas líneas no tienen partida arancelaria: puedes ponerla en la categoría del producto (Categorías → partida HS).</p>
      )}
    </main>
  );
}

export default function Page(props: PageProps<"/admin/pedidos/[numero]/aduana">) {
  return <Suspense fallback={<div className="flex-1" />}><Customs params={props.params} /></Suspense>;
}
