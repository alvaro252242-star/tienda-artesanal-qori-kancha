import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { OrderNoteForm, OrderStatusForm, ShipmentForm, VerifyPaymentForm } from "@/modules/admin/orders/forms";
import { COUNTRY_NAMES } from "@/modules/checkout/options";
import { AdminShell } from "@/modules/admin/shell";
import { type OrderStatus, PAYMENT_STATUS_LABEL, STATUS_LABEL } from "@/modules/orders/orders";

export const metadata: Metadata = { title: "Pedido", robots: { index: false } };

const NEXT: Record<OrderStatus, ("preparing" | "shipped" | "in_transit" | "delivered" | "cancelled")[]> = {
  pending_payment: ["cancelled"],
  paid: ["preparing", "cancelled"],
  preparing: ["shipped", "delivered", "cancelled"],
  shipped: ["in_transit", "delivered"],
  in_transit: ["delivered"],
  delivered: [],
  cancelled: [],
  refunded: [],
};

async function OrderDetail({ params }: { params: PageProps<"/admin/pedidos/[numero]">["params"] }) {
  const { numero } = await params;
  const number = decodeURIComponent(numero).toUpperCase();
  const me = await requirePermission("orders.view", `/admin/pedidos/${number}`);
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("orders")
    .select(`*, items:order_items(id, product_name, sku, quantity, unit_price_cents, personalization, product_id),
      payments(id, method, amount_cents, status, operation_code, evidence_path, rejection_reason, created_at, verified_at, kind),
      history:order_status_history(to_status, note, created_at), notes:order_notes(body, created_at),
      shipment:shipments(carrier, tracking_number, tracking_url, packages, weight_g, customs, shipped_at),
      option:shipping_options(label, carrier)`)
    .eq("number", number)
    .maybeSingle();
  if (!o) notFound();
  const contact = (o.contact ?? {}) as { email?: string; full_name?: string; phone?: string };
  const address = o.shipping_address as Record<string, string> | null;
  type Pay = { id: string; method: string; amount_cents: number; status: keyof typeof PAYMENT_STATUS_LABEL; operation_code: string | null;
    rejection_reason: string | null; created_at: string; kind: string };
  const payments = ((o.payments ?? []) as Pay[]).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const history = ((o.history ?? []) as { to_status: OrderStatus; note: string | null; created_at: string }[]).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const notes = ((o.notes ?? []) as { body: string; created_at: string }[]).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const status = o.status as OrderStatus;
  const whatsapp = contact.phone?.replace(/[^\d]/g, "");
  type Ship = { carrier: string; tracking_number: string | null; tracking_url: string | null; packages: number; weight_g: number | null; customs: unknown; shipped_at: string };
  const shipment = (Array.isArray(o.shipment) ? o.shipment[0] : o.shipment) as Ship | null;
  const option = (Array.isArray(o.option) ? o.option[0] : o.option) as { label: string; carrier: string | null } | null;
  // Con dirección, "Enviado" se marca registrando el despacho (empresa y guía); el botón suelto queda para recojos.
  const next = NEXT[status].filter((s) => !(address && s === "shipped"));
  const canShip = !!address && !shipment && (status === "paid" || status === "preparing") && me.permissions.includes("shipping.manage");

  return (
    <AdminShell me={me}>
      <Link href="/admin/pedidos" className="text-sm text-brown">← Pedidos</Link>
      <div className="mt-4 mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{STATUS_LABEL[status]}{o.is_test ? " · prueba" : ""}</p>
          <h1 className="mt-2 font-display text-4xl font-medium">Pedido {o.number}</h1>
          <p className="text-sm text-ink-muted">{formatDate(o.created_at)} · {o.channel === "custom" ? "Personalizado" : "Tienda online"}</p>
        </div>
        <p className="font-display text-4xl">{formatMoney(Number(o.total_cents), o.currency)}</p>
      </div>

      <div className="grid gap-12 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-12">
          <section>
            <h2 className="eyebrow">Pagos</h2>
            {payments.length === 0 && <p className="mt-3 text-ink-muted">El cliente aún no informó un pago.</p>}
            <ul className="mt-3 space-y-4">
              {payments.map((p) => (
                <li key={p.id} className={`border p-4 ${p.status === "pending_verification" ? "border-wood bg-cream" : "border-beige"}`}>
                  <p className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{p.method.toUpperCase()} · {formatMoney(Number(p.amount_cents), o.currency)}{p.kind !== "full" ? ` (${p.kind === "deposit" ? "anticipo" : "saldo"})` : ""}</span>
                    <span className="text-sm">{PAYMENT_STATUS_LABEL[p.status]}</span>
                  </p>
                  <p className="text-sm text-ink-muted">N.º de operación: <strong className="text-ink">{p.operation_code ?? "—"}</strong> · {formatDate(p.created_at)}</p>
                  {p.rejection_reason && <p className="text-sm text-status-error">Motivo: {p.rejection_reason}</p>}
                  {p.status === "pending_verification" && (
                    <>
                      <p className="mt-2 text-sm">Revisa en tu app de Yape, Plin o banco que llegó este monto con ese número de operación antes de aprobar.</p>
                      <VerifyPaymentForm paymentId={p.id} number={o.number} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="eyebrow">Productos</h2>
            <ul className="mt-3 divide-y divide-beige border-y border-beige">
              {(o.items ?? []).map((it: { id: string; product_name: string; sku: string; quantity: number; unit_price_cents: number; product_id: string | null }) => (
                <li key={it.id} className="flex justify-between gap-4 py-3">
                  <span>
                    {it.quantity} × {it.product_id ? <Link href={`/admin/productos/${it.product_id}`} className="hover:text-brown">{it.product_name}</Link> : it.product_name}
                    <span className="block text-xs text-ink-muted">{it.sku}</span>
                  </span>
                  <span>{formatMoney(Number(it.unit_price_cents) * it.quantity, o.currency)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 ml-auto max-w-xs space-y-1 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(Number(o.subtotal_cents), o.currency)}</dd></div>
              <div className="flex justify-between"><dt>Entrega</dt><dd>{formatMoney(Number(o.shipping_cents), o.currency)}</dd></div>
              <div className="flex justify-between font-medium"><dt>Total</dt><dd>{formatMoney(Number(o.total_cents), o.currency)}</dd></div>
            </dl>
          </section>

          <section>
            <h2 className="eyebrow">Historial</h2>
            <ol className="mt-3 space-y-2 border-l border-beige pl-4 text-sm">
              {history.map((h, i) => (
                <li key={i}><strong>{STATUS_LABEL[h.to_status]}</strong> · {formatDate(h.created_at)}{h.note ? ` · ${h.note}` : ""}</li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-10">
          {canShip && (
            <section>
              <h2 className="eyebrow">Despachar</h2>
              <div className="mt-3"><ShipmentForm orderId={o.id} number={o.number} carrier={option?.carrier ?? null} weightG={o.shipping_weight_g} /></div>
            </section>
          )}
          {next.length > 0 && (
            <section>
              <h2 className="eyebrow">Cambiar estado</h2>
              <div className="mt-3"><OrderStatusForm orderId={o.id} number={o.number} next={next} /></div>
              {status === "pending_payment" && <p className="mt-2 text-xs text-ink-muted">“Pagado” se marca solo al aprobar el pago.</p>}
            </section>
          )}
          <section>
            <h2 className="eyebrow">Cliente</h2>
            <p className="mt-3">{contact.full_name ?? "—"}</p>
            {contact.email && <a href={`mailto:${contact.email}`} className="block text-sm text-brown">{contact.email}</a>}
            {contact.phone && <p className="text-sm">{contact.phone}</p>}
            {whatsapp && whatsapp.length >= 9 && (
              <a href={`https://wa.me/${whatsapp.length === 9 ? `51${whatsapp}` : whatsapp}?text=${encodeURIComponent(`Hola, te escribimos de Artesanías Qori Kancha por tu pedido ${o.number}.`)}`}
                target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sm text-brown underline underline-offset-4">Escribir por WhatsApp ↗</a>
            )}
          </section>
          <section>
            <h2 className="eyebrow">Entrega</h2>
            <p className="mt-3">{option?.label ?? (o.shipping_option === "pickup" ? "Recojo en tienda" : o.shipping_option ?? "—")}</p>
            {address && <address className="text-sm not-italic">{[address.recipient, address.line1, address.line2, address.city, address.region, address.postal_code, COUNTRY_NAMES[address.country] ?? address.country, address.reference].filter(Boolean).join(", ")}</address>}
            {o.shipping_weight_g != null && <p className="mt-1 text-xs text-ink-muted">Peso estimado: {(o.shipping_weight_g / 1000).toFixed(2)} kg</p>}
            {shipment && (
              <div className="mt-3 border-l-2 border-wood pl-3 text-sm">
                <p>Enviado con <strong>{shipment.carrier}</strong> · {formatDate(shipment.shipped_at)}</p>
                {shipment.tracking_number && <p>Guía: {shipment.tracking_url
                  ? <a href={shipment.tracking_url} target="_blank" rel="noopener noreferrer" className="text-brown underline underline-offset-4">{shipment.tracking_number} ↗</a>
                  : shipment.tracking_number}</p>}
                <p className="text-xs text-ink-muted">{shipment.packages} bulto{shipment.packages === 1 ? "" : "s"}{shipment.weight_g ? ` · ${(shipment.weight_g / 1000).toFixed(2)} kg` : ""}</p>
              </div>
            )}
            {address && address.country !== "PE" && (
              <Link href={`/admin/pedidos/${o.number}/aduana`} className="mt-3 inline-block text-sm text-brown underline underline-offset-4">Declaración de contenido para aduana</Link>
            )}
            {o.customer_note && <p className="mt-3 border-l-2 border-beige pl-3 text-sm">“{o.customer_note}”</p>}
          </section>
          <section>
            <h2 className="eyebrow">Notas internas</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {notes.map((n, i) => <li key={i} className="bg-cream p-3">{n.body}<span className="block text-xs text-ink-muted">{formatDate(n.created_at)}</span></li>)}
            </ul>
            <div className="mt-3"><OrderNoteForm orderId={o.id} number={o.number} /></div>
          </section>
        </aside>
      </div>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/pedidos/[numero]">) {
  return <Suspense fallback={<div className="flex-1" />}><OrderDetail params={props.params} /></Suspense>;
}
