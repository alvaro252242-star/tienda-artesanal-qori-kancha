"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { centsToInput } from "../utils";
import { Status } from "../products/product-form";
import { saveShippingDefaults, saveShippingOption, saveStoreSettings, savePaymentMethod } from "./actions";

const input = "mt-1 h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";
const PLACEHOLDER: Record<string, string> = {
  yape: "Yapea al 999 999 999 a nombre de …\nEn el mensaje escribe tu número de pedido.",
  plin: "Plin al 999 999 999 a nombre de …",
  transfer: "BCP soles 000-0000000-0-00 · CCI 000…\nTitular: …",
};

export function PaymentMethodForm({ m }: { m: { key: string; label: string; enabled: boolean; isTestMode: boolean; instructions: string | null } }) {
  const [state, action, pending] = useActionState(savePaymentMethod, { status: "idle" });
  return (
    <form action={action} className={`space-y-3 border p-5 transition-colors ${m.enabled ? "border-wood bg-cream" : "border-beige"}`}>
      <input type="hidden" name="key" value={m.key} />
      <div className="flex items-center justify-between gap-4">
        <h3 className="font-display text-2xl">{m.label}</h3>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="enabled" defaultChecked={m.enabled} className="size-4 accent-brown" /> Activo</label>
      </div>
      <label className="block text-xs">Instrucciones que verá el cliente
        <textarea name="instructions" rows={3} maxLength={1000} defaultValue={m.instructions ?? ""} placeholder={PLACEHOLDER[m.key]}
          className="mt-1 block w-full rounded-xs border border-beige bg-warm-white px-3 py-2 text-sm" />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="testMode" defaultChecked={m.isTestMode} className="size-4 accent-brown" />
        Modo de prueba (los pedidos se marcan como prueba y no cuentan como ventas)
      </label>
      <div className="flex items-center gap-3"><Button type="submit" variant="secondary" disabled={pending}>Guardar</Button><Status state={state} /></div>
    </form>
  );
}

export type ShippingRow = {
  key: string; label: string; description: string | null; priceCents: number; requiresAddress: boolean; countries: string[]; enabled: boolean; position: number;
  perKgCents: number; freeOverCents: number | null; maxWeightG: number | null; etaMin: number | null; etaMax: number | null; carrier: string | null;
};

export function ShippingForm({ s }: { s?: ShippingRow }) {
  const [state, action, pending] = useActionState(saveShippingOption, { status: "idle" });
  return (
    <form action={action} className={`grid gap-3 border p-5 sm:grid-cols-6 ${s?.enabled ? "border-wood bg-cream" : "border-beige"}`}>
      {s && <input type="hidden" name="key" value={s.key} />}
      <label className="text-xs sm:col-span-3">Nombre<input name="label" required defaultValue={s?.label} placeholder="Envío en Cusco" className={input} /></label>
      <label className="text-xs">Precio hasta 1 kg (S/)<input name="price" inputMode="decimal" defaultValue={centsToInput(s?.priceCents ?? 0)} className={input} /></label>
      <label className="text-xs">Países<input name="countries" defaultValue={s?.countries.join(", ") ?? "PE"} className={input} /></label>
      <label className="text-xs">Orden<input name="position" type="number" min={0} defaultValue={s?.position ?? 0} className={input} /></label>
      <label className="text-xs">Cada kg adicional (S/)<input name="perKg" inputMode="decimal" defaultValue={centsToInput(s?.perKgCents ?? 0)} className={input} /></label>
      <label className="text-xs">Gratis desde (S/)<input name="freeOver" inputMode="decimal" defaultValue={centsToInput(s?.freeOverCents)} placeholder="—" className={input} /></label>
      <label className="text-xs">Peso máximo (kg)<input name="maxKg" inputMode="decimal" defaultValue={s?.maxWeightG ? String(s.maxWeightG / 1000) : ""} placeholder="—" className={input} /></label>
      <label className="text-xs">Llega en (días, mín.)<input name="etaMin" inputMode="numeric" defaultValue={s?.etaMin ?? ""} className={input} /></label>
      <label className="text-xs">Llega en (días, máx.)<input name="etaMax" inputMode="numeric" defaultValue={s?.etaMax ?? ""} className={input} /></label>
      <label className="text-xs">Empresa<input name="carrier" defaultValue={s?.carrier ?? ""} placeholder="Olva, Shalom, DHL…" className={input} /></label>
      <label className="text-xs sm:col-span-6">Descripción para el cliente
        <input name="description" defaultValue={s?.description ?? ""} placeholder="Entrega en 1 a 3 días hábiles" className={input} />
      </label>
      <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-6">
        <label className="flex items-center gap-2"><input type="checkbox" name="requiresAddress" defaultChecked={s?.requiresAddress ?? true} className="accent-brown" /> Pide dirección</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={s?.enabled ?? true} className="accent-brown" /> Activa</label>
        <Button type="submit" variant={s ? "secondary" : "primary"} disabled={pending}>{s ? "Guardar" : "Agregar opción"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function StoreSettingsForm({ v }: { v: { contactEmail: string; contactPhone: string; whatsapp: string; address: string; instagram: string; facebook: string; tiktok: string } }) {
  const [state, action, pending] = useActionState(saveStoreSettings, { status: "idle" });
  const f = (name: keyof typeof v, label: string, placeholder = "") => (
    <label className="text-xs">{label}<input name={name} defaultValue={v[name]} placeholder={placeholder} className={input} /></label>
  );
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {f("contactEmail", "Correo de contacto")}
      {f("contactPhone", "Teléfono")}
      {f("whatsapp", "WhatsApp", "+51 999 999 999")}
      {f("address", "Dirección de la tienda")}
      {f("instagram", "Instagram (enlace)")}
      {f("facebook", "Facebook (enlace)")}
      {f("tiktok", "TikTok (enlace)")}
      <div className="flex items-center gap-3 sm:col-span-2"><Button type="submit" variant="secondary" disabled={pending}>Guardar</Button><Status state={state} /></div>
    </form>
  );
}

export function ShippingDefaultsForm({ defaultWeightG, usdRate, rateUpdatedAt }: { defaultWeightG: number; usdRate: number | null; rateUpdatedAt: string | null }) {
  const [state, action, pending] = useActionState(saveShippingDefaults, { status: "idle" });
  return (
    <form action={action} className="grid gap-3 border border-beige p-5 sm:grid-cols-3">
      <label className="text-xs">Peso por defecto de un producto sin peso (kg)
        <input name="defaultWeightKg" inputMode="decimal" required defaultValue={String(defaultWeightG / 1000)} className={input} />
      </label>
      <label className="text-xs">Tipo de cambio: soles por 1 dólar
        <input name="usdRate" inputMode="decimal" defaultValue={usdRate ?? ""} placeholder="Vacío = no mostrar dólares" className={input} />
      </label>
      <div className="flex items-end gap-3"><Button type="submit" variant="secondary" disabled={pending}>Guardar</Button><Status state={state} /></div>
      <p className="text-xs text-ink-muted sm:col-span-3">
        El cobro siempre es en soles. Con un tipo de cambio, los clientes pueden ver un precio aproximado en dólares
        {rateUpdatedAt ? ` (actualizado el ${new Date(rateUpdatedAt).toLocaleDateString("es-PE")})` : ""}. Revísalo cada semana.
      </p>
    </form>
  );
}
