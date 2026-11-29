import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { formatAccessCode, formatDate, formatMoney } from "@/lib/format";
import {
  type OrderStatus,
  PAYMENT_STATUS_LABEL,
  STATUS_LABEL,
  getOrderSummary,
  normalizeCode,
  savedOrderCode,
} from "@/modules/orders/orders";
import { PaymentReportForm } from "@/modules/orders/payment-form";
import { etaLabel } from "@/modules/checkout/eta";
import { COUNTRY_NAMES } from "@/modules/checkout/options";

export const metadata: Metadata = { title: "Tu pedido", robots: { index: false, follow: false } };

const STEPS: OrderStatus[] = ["pending_payment", "paid", "preparing", "shipped", "delivered"];

export default function OrderPage({ params, searchParams }: PageProps<"/pedido/[numero]">) {
  return (
    <div className="mx-auto max-w-4xl px-5 py-12 sm:px-8 lg:py-16">
      <Suspense fallback={<p className="text-ink-muted">Buscando tu pedido…</p>}>
        <Order params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Order({ params, searchParams }: PageProps<"/pedido/[numero]">) {
  const [{ numero }, sp] = await Promise.all([params, searchParams]);
  const number = decodeURIComponent(numero).toUpperCase();
  const code = normalizeCode(typeof sp.codigo === "string" ? sp.codigo : null) ?? (await savedOrderCode(number));
  const order = await getOrderSummary(number, code);
  const isNew = sp.nuevo === "1";

  if (!order) {
    return (
      <div className="max-w-xl">
        <h1 className="font-display text-4xl font-medium">No encontramos ese pedido</h1>
        <p className="mt-4 text-ink-muted">
          Revisa el número y el código de seguimiento, o ingresa a tu cuenta si compraste con ella.
        </p>
        <Link href="/seguimiento" className={`${buttonClasses("primary")} mt-8`}>Buscar pedido</Link>
      </div>
    );
  }

  const balance = order.total_cents - order.paid_cents;
  const pendingVerification = order.payments.some((p) => p.status === "pending_verification");
  const currentStep = STEPS.indexOf(order.status === "in_transit" ? "shipped" : order.status);

  return (
    <>
      {order.is_test && (
        <p className="mb-6 border-l-2 border-status-warn bg-cream px-4 py-2 text-sm">Pedido de prueba: no es una venta real.</p>
      )}
      <p className="eyebrow">{isNew ? "¡Gracias por tu compra!" : "Seguimiento"}</p>
      <h1 className="mt-3 font-display text-5xl font-medium">Pedido {order.number}</h1>
      <p className="mt-2 text-ink-muted">{formatDate(order.created_at)}</p>

      {isNew && code && (
        <div className="mt-8 border border-wood/50 bg-cream p-6">
          <p className="font-medium">Guarda estos datos para seguir tu pedido sin cuenta:</p>
          <p className="mt-3 text-sm">Número: <strong>{order.number}</strong></p>
          <p className="text-sm">Código de seguimiento: <strong className="font-mono tracking-wider">{formatAccessCode(code)}</strong></p>
          <p className="mt-3 text-xs text-ink-muted">No compartas el código: con él se puede ver tu pedido.</p>
        </div>
      )}

      {order.status === "cancelled" || order.status === "refunded" ? (
        <p className="mt-10 font-display text-3xl text-status-error">{STATUS_LABEL[order.status]}</p>
      ) : (
        <ol className="mt-10 grid grid-cols-5 gap-2 text-center text-xs" aria-label="Estado del pedido">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === currentStep ? "step" : undefined}>
              <span className={`block h-1 ${i <= currentStep ? "bg-brown" : "bg-beige"}`} />
              <span className={`mt-2 block ${i === currentStep ? "font-semibold text-ink" : "text-ink-muted"}`}>{STATUS_LABEL[s]}</span>
            </li>
          ))}
        </ol>
      )}

      {order.status === "pending_payment" && order.channel === "online" && (
        <section className="mt-12 grid gap-8 bg-cream p-6 sm:p-8 lg:grid-cols-2">
          <div>
            <h2 className="font-display text-3xl">Cómo pagar</h2>
            <p className="mt-2">Monto a pagar: <strong>{formatMoney(balance, order.currency)}</strong></p>
            <ul className="mt-4 space-y-4">
              {order.payment_methods.map((m) => (
                <li key={m.key}>
                  <p className="font-medium">{m.label}</p>
                  <p className="text-sm whitespace-pre-line text-ink-muted">
                    {m.instructions || "La tienda te enviará los datos de pago por correo o WhatsApp."}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-ink-muted">
              Reservamos tu pedido por 48 horas. Si no recibimos el pago en ese plazo, se cancela automáticamente.
            </p>
          </div>
          <div>
            <h2 className="font-display text-3xl">Ya pagué</h2>
            {pendingVerification ? (
              <p className="mt-3">Estamos verificando tu pago. Te avisaremos cuando quede confirmado.</p>
            ) : (
              <div className="mt-4">
                <PaymentReportForm
                  orderId={order.id}
                  orderNumber={order.number}
                  code={code}
                  methods={order.payment_methods.map((m) => ({ key: m.key, label: m.label }))}
                />
              </div>
            )}
          </div>
        </section>
      )}

      <section className="mt-12">
        <h2 className="eyebrow">Productos</h2>
        <ul className="mt-4 divide-y divide-beige border-y border-beige">
          {order.items.map((it, i) => (
            <li key={`${it.sku}-${i}`} className="flex justify-between gap-4 py-4">
              <span>
                {it.quantity} ×{" "}
                {it.product_slug ? <Link href={`/productos/${it.product_slug}`} className="hover:text-brown">{it.name}</Link> : it.name}
              </span>
              <span>{formatMoney(it.unit_price_cents * it.quantity, order.currency)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 ml-auto max-w-xs space-y-2 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatMoney(order.subtotal_cents, order.currency)}</dd></div>
          {order.discount_cents > 0 && (
            <div className="flex justify-between"><dt>Descuento</dt><dd>−{formatMoney(order.discount_cents, order.currency)}</dd></div>
          )}
          <div className="flex justify-between">
            <dt>{order.shipping?.label ?? "Entrega"}</dt>
            <dd>{order.shipping_cents === 0 ? "Gratis" : formatMoney(order.shipping_cents, order.currency)}</dd>
          </div>
          <div className="flex justify-between border-t border-beige pt-2 font-medium">
            <dt>Total</dt><dd>{formatMoney(order.total_cents, order.currency)}</dd>
          </div>
        </dl>
      </section>

      <section className="mt-12 grid gap-8 sm:grid-cols-2">
        <div>
          <h2 className="eyebrow">Entrega</h2>
          <p className="mt-3 font-medium">{order.shipping?.label}</p>
          {order.shipping?.description && <p className="text-sm text-ink-muted">{order.shipping.description}</p>}
          {!order.shipment && etaLabel(order.shipping?.eta_min_days, order.shipping?.eta_max_days) && (
            <p className="text-sm text-ink-muted">{etaLabel(order.shipping?.eta_min_days, order.shipping?.eta_max_days)} desde el envío</p>
          )}
          {order.shipment && (
            <div className="mt-3 border-l-2 border-wood bg-cream px-4 py-3 text-sm">
              <p>Enviado con <strong>{order.shipment.carrier}</strong> el {formatDate(order.shipment.shipped_at)}</p>
              {order.shipment.tracking_number && (
                <p className="mt-1">N.º de seguimiento:{" "}
                  {order.shipment.tracking_url ? (
                    <a href={order.shipment.tracking_url} target="_blank" rel="noopener noreferrer" className="font-medium text-brown underline underline-offset-4">
                      {order.shipment.tracking_number} ↗
                    </a>
                  ) : <strong>{order.shipment.tracking_number}</strong>}
                </p>
              )}
            </div>
          )}
          {order.shipping_address && (
            <address className="mt-3 text-sm not-italic">
              {[order.shipping_address.recipient, order.shipping_address.line1, order.shipping_address.line2,
                [order.shipping_address.city, order.shipping_address.region].filter(Boolean).join(", "),
                COUNTRY_NAMES[order.shipping_address.country] ?? order.shipping_address.country].filter(Boolean).map((l) => <span key={l} className="block">{l}</span>)}
            </address>
          )}
        </div>
        {order.payments.length > 0 && (
          <div>
            <h2 className="eyebrow">Pagos informados</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {order.payments.map((p, i) => (
                <li key={i}>
                  {p.method} · {formatMoney(p.amount_cents, order.currency)} · {PAYMENT_STATUS_LABEL[p.status]}
                  {p.rejection_reason && <span className="block text-status-error">Motivo: {p.rejection_reason}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}
