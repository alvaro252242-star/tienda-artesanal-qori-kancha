"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { type CheckoutState, placeOrder } from "./actions";
import { ApproxUsd } from "@/modules/currency/currency";
import { etaLabel } from "./eta";
import type { PaymentMethod, ShippingOption } from "./options";

export type SavedAddress = {
  id: string; label: string | null; recipient: string; line1: string; line2: string | null; city: string;
  region: string | null; postal_code: string | null; country: string; is_default: boolean;
};

export function CheckoutForm({
  shipping,
  payments,
  subtotalCents,
  currency,
  defaults,
  countryNames,
  savedAddresses = [],
}: {
  shipping: ShippingOption[];
  payments: PaymentMethod[];
  subtotalCents: number;
  currency: string;
  defaults: { email?: string; fullName?: string; phone?: string };
  countryNames: Record<string, string>;
  savedAddresses?: SavedAddress[];
}) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(placeOrder, { status: "idle" });
  const [shipKey, setShipKey] = useState(shipping.find((s) => s.available !== false)?.key ?? "");
  const ship = shipping.find((s) => s.key === shipKey);
  const e = state.fieldErrors ?? {};
  const testMode = payments.some((p) => p.isTestMode);
  const usable = savedAddresses.filter((a) => !ship || ship.countries.length === 0 || ship.countries.includes(a.country));
  const [addrId, setAddrId] = useState(usable[0]?.id ?? "");
  const addr = usable.find((a) => a.id === addrId);

  return (
    <form action={action} className="grid gap-12 lg:grid-cols-[1fr_22rem]" noValidate>
      <div className="space-y-12">
        {state.status === "error" && state.message && (
          <p role="alert" className="border-l-2 border-status-error bg-cream px-4 py-3 text-sm">{state.message}</p>
        )}

        <fieldset className="space-y-5">
          <legend className="font-display text-3xl">1. Tus datos</legend>
          <Field label="Correo" name="email" type="email" autoComplete="email" required defaultValue={defaults.email} errors={e.email} />
          <Field label="Nombre completo" name="fullName" autoComplete="name" required defaultValue={defaults.fullName} errors={e.fullName} />
          <Field label="Teléfono o WhatsApp (opcional)" name="phone" type="tel" autoComplete="tel" defaultValue={defaults.phone} errors={e.phone} />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-3xl">2. Entrega</legend>
          {shipping.map((s) => (
            <label key={s.key} className={`flex gap-4 border border-beige p-4 has-checked:border-brown has-checked:bg-cream ${s.available === false ? "opacity-50" : "cursor-pointer"}`}>
              <input
                type="radio"
                name="shipping"
                value={s.key}
                checked={shipKey === s.key}
                disabled={s.available === false}
                onChange={() => setShipKey(s.key)}
                className="mt-1 accent-brown"
              />
              <span className="flex-1">
                <span className="flex justify-between gap-4 font-medium">
                  {s.label}
                  <span>{s.priceCents === 0 ? "Gratis" : formatMoney(s.priceCents, s.currency)}</span>
                </span>
                {s.description && <span className="mt-1 block text-sm text-ink-muted">{s.description}</span>}
                {etaLabel(s.etaMinDays, s.etaMaxDays) && <span className="mt-1 block text-xs text-ink-muted">{etaLabel(s.etaMinDays, s.etaMaxDays)}</span>}
                {s.available === false && <span className="mt-1 block text-xs text-status-error">Tu pedido pesa más de lo que admite esta opción</span>}
              </span>
            </label>
          ))}
          {e.shipping && <p className="text-sm text-status-error">{e.shipping[0]}</p>}
          <input type="hidden" name="requiresAddress" value={ship?.requiresAddress ? "true" : "false"} />

          {ship?.requiresAddress && (
            <div key={addrId || "nueva"} className="grid gap-5 pt-4 sm:grid-cols-2">
              {usable.length > 0 && (
                <div className="sm:col-span-2">
                  <label htmlFor="f-saved" className="block text-sm font-medium">Tus direcciones</label>
                  <select id="f-saved" value={addrId} onChange={(ev) => setAddrId(ev.target.value)}
                    className="mt-2 h-12 w-full rounded-xs border border-beige bg-warm-white px-4">
                    {usable.map((a) => <option key={a.id} value={a.id}>{a.label ? `${a.label}: ` : ""}{a.line1}, {a.city}</option>)}
                    <option value="">Otra dirección</option>
                  </select>
                </div>
              )}
              <div className="sm:col-span-2"><Field label="Quién recibe" name="recipient" autoComplete="name" defaultValue={addr?.recipient} errors={e.recipient} /></div>
              <div className="sm:col-span-2"><Field label="Dirección" name="line1" autoComplete="address-line1" defaultValue={addr?.line1} errors={e.line1} /></div>
              <div className="sm:col-span-2"><Field label="Departamento, piso, interior (opcional)" name="line2" autoComplete="address-line2" defaultValue={addr?.line2 ?? undefined} /></div>
              <Field label="Ciudad" name="city" autoComplete="address-level2" defaultValue={addr?.city} errors={e.city} />
              <Field label="Región o provincia" name="region" autoComplete="address-level1" defaultValue={addr?.region ?? undefined} />
              <Field label="Código postal (opcional)" name="postalCode" autoComplete="postal-code" defaultValue={addr?.postal_code ?? undefined} />
              <div>
                <label htmlFor="f-country" className="block text-sm font-medium">País</label>
                <select id="f-country" name="country" autoComplete="country" defaultValue={addr && ship.countries.includes(addr.country) ? addr.country : ship.countries[0]}
                  className="mt-2 h-12 w-full rounded-xs border border-beige bg-warm-white px-4">
                  {ship.countries.map((c) => <option key={c} value={c}>{countryNames[c] ?? c}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2"><Field label="Referencia para encontrar la dirección (opcional)" name="reference" /></div>
            </div>
          )}
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="font-display text-3xl">3. Pago</legend>
          <p className="text-sm text-ink-muted">
            Al confirmar verás los datos para pagar. Tu pedido se confirma cuando verificamos el pago;
            una captura por sí sola no confirma la compra.
          </p>
          {payments.map((p, i) => (
            <label key={p.key} className="flex cursor-pointer items-center gap-4 border border-beige p-4 has-checked:border-brown has-checked:bg-cream">
              <input type="radio" name="payment" value={p.key} defaultChecked={i === 0} className="accent-brown" />
              <span className="font-medium">{p.label}</span>
            </label>
          ))}
          {e.payment && <p className="text-sm text-status-error">{e.payment[0]}</p>}
        </fieldset>

        <div>
          <label htmlFor="f-note" className="block text-sm font-medium">Nota para la tienda (opcional)</label>
          <textarea id="f-note" name="note" maxLength={1000} rows={3}
            className="mt-2 block w-full rounded-xs border border-beige bg-warm-white px-4 py-3" />
        </div>
      </div>

      <aside className="h-fit space-y-4 bg-cream p-6 lg:sticky lg:top-6">
        <h2 className="font-display text-2xl">Resumen</h2>
        <div className="flex justify-between text-sm"><span>Subtotal</span><span>{formatMoney(subtotalCents, currency)}</span></div>
        <div className="flex justify-between text-sm">
          <span>Entrega</span>
          <span>{ship ? (ship.priceCents === 0 ? "Gratis" : formatMoney(ship.priceCents, ship.currency)) : "—"}</span>
        </div>
        <div className="flex justify-between border-t border-beige pt-4 font-medium">
          <span>Total</span>
          <span className="text-right">{formatMoney(subtotalCents + (ship?.priceCents ?? 0), currency)}
            <ApproxUsd cents={subtotalCents + (ship?.priceCents ?? 0)} currency={currency} className="block font-normal" /></span>
        </div>
        <p className="text-xs text-ink-muted">El total final lo calcula la tienda con los precios vigentes.</p>
        {testMode && (
          <p className="border-l-2 border-status-warn pl-3 text-xs">Modo de prueba: este pedido se marcará como prueba.</p>
        )}
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="accept" className="mt-1 accent-brown" />
          <span>
            Acepto las condiciones de compra y que reservemos el stock por 48 horas mientras informo el pago.
          </span>
        </label>
        {e.accept && <p className="text-sm text-status-error">{e.accept[0]}</p>}
        <Button type="submit" disabled={pending} className="w-full">{pending ? "Confirmando…" : "Confirmar pedido"}</Button>
        <Link href="/carrito" className="block text-center text-sm text-brown underline-offset-4 hover:underline">Volver al carrito</Link>
      </aside>
    </form>
  );
}
