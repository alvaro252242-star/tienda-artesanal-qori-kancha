import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "@/modules/admin/pos/print-button";

export const metadata: Metadata = { title: "Comprobante de venta", robots: { index: false } };

const METHOD: Record<string, string> = { cash: "Efectivo", card: "Tarjeta", yape: "Yape", plin: "Plin", transfer: "Transferencia" };

async function Ticket({ params }: { params: PageProps<"/admin/caja/ticket/[numero]">["params"] }) {
  const { numero } = await params;
  await requirePermission("orders.view", `/admin/caja/ticket/${numero}`);
  if (!/^QK-\d{1,10}$/.test(numero)) notFound();
  const supabase = await createClient();
  const { data: o } = await supabase.from("orders")
    .select("number, status, subtotal_cents, discount_cents, total_cents, created_at, is_test, channel, location:inventory_locations(name), items:order_items(product_name, sku, quantity, unit_price_cents), payments(method, amount_cents, status)")
    .eq("number", numero).eq("channel", "pos").maybeSingle();
  if (!o) notFound();
  const order = o as unknown as {
    number: string; status: string; subtotal_cents: number; discount_cents: number; total_cents: number; created_at: string; is_test: boolean;
    location: { name: string } | null; items: { product_name: string; sku: string; quantity: number; unit_price_cents: number }[];
    payments: { method: string; amount_cents: number; status: string }[];
  };

  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 py-10 print:max-w-none print:p-0">
      <div className="mb-6 flex justify-between text-sm print:hidden">
        <Link href="/admin/caja" className="text-brown hover:underline">← Caja</Link>
        <PrintButton />
      </div>
      <article className="border border-beige bg-warm-white p-6 font-mono text-sm print:border-0">
        <header className="text-center">
          <p className="font-display text-2xl not-italic">Artesanías Qori Kancha</p>
          <p className="text-xs text-ink-muted">{order.location?.name}</p>
          <p className="mt-3">Venta {order.number}</p>
          <p className="text-xs">{formatDate(order.created_at)}</p>
          {order.is_test && <p className="mt-2 text-xs font-bold">VENTA DE PRUEBA</p>}
          {order.status === "refunded" && <p className="mt-2 text-xs font-bold">ANULADA</p>}
        </header>
        <ul className="mt-5 space-y-2 border-y border-dashed border-ink-muted py-4">
          {order.items.map((i) => (
            <li key={i.sku}>
              <span className="block">{i.product_name}</span>
              <span className="flex justify-between text-xs"><span>{i.quantity} × {formatMoney(Number(i.unit_price_cents))}</span><span>{formatMoney(Number(i.unit_price_cents) * i.quantity)}</span></span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 space-y-1">
          {Number(order.discount_cents) > 0 && <div className="flex justify-between"><dt>Descuento</dt><dd>−{formatMoney(Number(order.discount_cents))}</dd></div>}
          <div className="flex justify-between font-bold"><dt>Total</dt><dd>{formatMoney(Number(order.total_cents))}</dd></div>
          {order.payments.map((p, i) => (
            <div key={i} className="flex justify-between text-xs"><dt>{METHOD[p.method] ?? p.method}{p.status === "refunded" ? " (devuelto)" : ""}</dt><dd>{formatMoney(Number(p.amount_cents))}</dd></div>
          ))}
        </dl>
        <p className="mt-6 text-center text-xs text-ink-muted">Comprobante interno de venta. Gracias por llevar arte hecho a mano.</p>
      </article>
    </main>
  );
}

export default function TicketPage(props: PageProps<"/admin/caja/ticket/[numero]">) {
  return <Suspense fallback={<div className="flex-1" />}><Ticket params={props.params} /></Suspense>;
}
