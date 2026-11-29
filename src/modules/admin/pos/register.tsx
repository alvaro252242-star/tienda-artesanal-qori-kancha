"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CameraScanner } from "../inventory/forms";
import { Status } from "../products/product-form";
import { type ActionState, parseMoney } from "../utils";
import { cashAdjust, closeSession, openSession, type PosProduct, posSale, searchPos, voidSale } from "./actions";

const idle: ActionState = { status: "idle" };
const input = "mt-1 h-12 w-full rounded-xs border border-beige bg-warm-white px-3";
const soles = (c: number) => `S/ ${(c / 100).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type Line = PosProduct & { quantity: number };
type Method = { key: string; label: string };

export function Register({ sessionId, methods, canDiscount, canTest }: {
  sessionId: string; methods: Method[]; canDiscount: boolean; canTest: boolean;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PosProduct[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState(methods[0]?.key ?? "cash");
  const [received, setReceived] = useState("");
  const [reference, setReference] = useState("");
  const [discount, setDiscount] = useState("");
  const [email, setEmail] = useState("");
  const [isTest, setIsTest] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string; number?: string } | null>(null);
  const [searching, startSearch] = useTransition();
  const [paying, startPay] = useTransition();
  const search = useRef<HTMLInputElement>(null);

  const subtotal = lines.reduce((s, l) => s + l.price_cents * l.quantity, 0);
  const discountCents = canDiscount ? Math.min(parseMoney(discount) ?? 0, subtotal) : 0;
  const total = subtotal - discountCents;
  const receivedCents = method === "cash" ? parseMoney(received) ?? 0 : total;
  const change = method === "cash" ? receivedCents - total : 0;
  const canPay = lines.length > 0 && total > 0 && (method !== "cash" || receivedCents >= total);
  // Billetes y monedas sugeridos para cobrar rápido en efectivo.
  const quick = useMemo(() => {
    const opts = new Set<number>([total]);
    for (const b of [1000, 2000, 5000, 10000, 20000]) if (b > total) opts.add(Math.ceil(total / b) * b);
    return [...opts].filter((x) => x > 0).sort((a, b) => a - b).slice(0, 4);
  }, [total]);

  const runSearch = (term: string, addIfExact = false) => startSearch(async () => {
    const r = await searchPos(sessionId, term);
    if (!r.ok) { setMsg({ ok: false, text: r.message ?? "No se pudo buscar" }); return; }
    setResults(r.items);
    const exact = r.items.find((i) => i.barcode === term.trim() || i.sku.toLowerCase() === term.trim().toLowerCase());
    if (addIfExact && exact) { add(exact); setQ(""); setResults([]); }
  });

  useEffect(() => { runSearch(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function add(p: PosProduct) {
    setMsg(null);
    const cur = lines.find((l) => l.variant_id === p.variant_id);
    const next = (cur?.quantity ?? 0) + 1;
    if (p.tracked && next > p.available) {
      setMsg({ ok: false, text: `Solo hay ${p.available} de ${p.product_name} en esta caja` });
    } else {
      setLines(cur ? lines.map((l) => (l.variant_id === p.variant_id ? { ...l, quantity: next } : l)) : [...lines, { ...p, quantity: 1 }]);
    }
    search.current?.focus();
  }
  const setQty = (id: string, qty: number) =>
    setLines((prev) => prev.flatMap((l) => (l.variant_id !== id ? [l] : qty <= 0 ? [] : [{ ...l, quantity: l.tracked ? Math.min(qty, l.available) : qty }])));

  const pay = () => startPay(async () => {
    const r = await posSale({
      sessionId,
      items: lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity })),
      payments: [{ method, amount_cents: receivedCents, reference: method === "cash" ? undefined : reference || undefined }],
      discountCents, customerEmail: email, isTest,
    });
    if (!r.ok) { setMsg({ ok: false, text: r.message }); return; }
    setMsg({ ok: true, number: r.number, text: `Venta ${r.number} por ${soles(r.total)}${r.change > 0 ? ` · vuelto ${soles(r.change)}` : ""}` });
    setLines([]); setReceived(""); setReference(""); setDiscount(""); setEmail(""); setIsTest(false);
    runSearch("");
  });

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_24rem]">
      <section>
        <form onSubmit={(e) => { e.preventDefault(); runSearch(q, true); }} className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 text-xs text-ink-muted">Buscar o escanear
            <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} autoFocus placeholder="Nombre, SKU o código" className={input} />
          </label>
          <Button type="submit" variant="secondary" size="lg" disabled={searching}>Buscar</Button>
        </form>
        <div className="mt-2"><CameraScanner onCode={(c) => { setQ(c); runSearch(c, true); }} /></div>
        <ul className={`mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 transition-opacity ${searching ? "opacity-60" : ""}`}>
          {results.map((p) => {
            const out = p.tracked && p.available <= 0;
            return (
              <li key={p.variant_id}>
                <button type="button" disabled={out} onClick={() => add(p)}
                  className="flex h-full w-full flex-col items-start rounded-xs border border-beige p-4 text-left transition-all duration-300 hover:-translate-y-0.5 hover:border-wood hover:bg-cream active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40">
                  <span className="font-medium">{p.product_name}</span>
                  <span className="text-xs text-ink-muted">{[p.variant_title, p.sku].filter(Boolean).join(" · ")}</span>
                  <span className="mt-auto flex w-full items-end justify-between pt-3">
                    <span className="font-display text-xl">{soles(p.price_cents)}</span>
                    <span className="text-xs text-ink-muted">{p.tracked ? (out ? "agotado" : `${p.available} en caja`) : "a pedido"}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {!searching && results.length === 0 && <p className="mt-6 text-sm text-ink-muted">No hay productos publicados que coincidan.</p>}
      </section>

      <aside className="h-fit space-y-5 border border-beige bg-cream p-5 lg:sticky lg:top-4">
        <h2 className="font-display text-2xl">Venta</h2>
        {lines.length === 0 && <p className="text-sm text-ink-muted">Toca un producto o escanéalo para agregarlo.</p>}
        <ul className="divide-y divide-beige">
          {lines.map((l) => (
            <li key={l.variant_id} className="reveal flex items-center gap-3 py-3">
              <span className="min-w-0 flex-1 text-sm">{l.product_name}<span className="block text-xs text-ink-muted">{soles(l.price_cents)} c/u</span></span>
              <span className="flex items-center gap-1">
                <button type="button" aria-label="Quitar uno" onClick={() => setQty(l.variant_id, l.quantity - 1)} className="h-9 w-9 rounded-xs border border-beige bg-warm-white">−</button>
                <span className="w-8 text-center tabular-nums">{l.quantity}</span>
                <button type="button" aria-label="Agregar uno" onClick={() => setQty(l.variant_id, l.quantity + 1)} className="h-9 w-9 rounded-xs border border-beige bg-warm-white">+</button>
              </span>
              <span className="w-24 text-right text-sm tabular-nums">{soles(l.price_cents * l.quantity)}</span>
            </li>
          ))}
        </ul>
        {canDiscount && lines.length > 0 && (
          <label className="block text-xs text-ink-muted">Descuento en soles (opcional)
            <input value={discount} onChange={(e) => setDiscount(e.target.value)} inputMode="decimal" placeholder="0.00" className={input} />
          </label>
        )}
        <div className="flex items-end justify-between border-t border-beige pt-4">
          <span className="text-sm text-ink-muted">Total{discountCents > 0 ? ` (−${soles(discountCents)})` : ""}</span>
          <span className="font-display text-4xl tabular-nums">{soles(total)}</span>
        </div>
        <fieldset aria-label="Medio de pago" className="flex flex-wrap gap-2">
          {methods.map((m) => (
            <label key={m.key} className={`cursor-pointer rounded-xs border px-3 py-2 text-sm transition-colors ${method === m.key ? "border-brown bg-warm-white" : "border-beige hover:border-wood"}`}>
              <input type="radio" name="method" value={m.key} checked={method === m.key} onChange={() => setMethod(m.key)} className="sr-only" />{m.label}
            </label>
          ))}
        </fieldset>
        {method === "cash" ? (
          <div className="space-y-2">
            <label className="block text-xs text-ink-muted">Recibido
              <input value={received} onChange={(e) => setReceived(e.target.value)} inputMode="decimal" placeholder="0.00" className={input} />
            </label>
            {total > 0 && (
              <div className="flex flex-wrap gap-2">
                {quick.map((v) => (
                  <button key={v} type="button" onClick={() => setReceived((v / 100).toFixed(2))} className="rounded-xs border border-beige bg-warm-white px-3 py-1.5 text-sm hover:border-wood">{soles(v)}</button>
                ))}
              </div>
            )}
            {receivedCents > 0 && <p className={`text-sm ${change < 0 ? "text-status-error" : ""}`}>{change < 0 ? `Faltan ${soles(-change)}` : `Vuelto: ${soles(change)}`}</p>}
          </div>
        ) : (
          <label className="block text-xs text-ink-muted">Código de operación o voucher (opcional)
            <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} className={input} />
          </label>
        )}
        <details className="text-sm">
          <summary className="cursor-pointer text-brown">Cliente (opcional)</summary>
          <label className="mt-2 block text-xs text-ink-muted">Correo, para guardar la compra en su historial
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" className={input} />
          </label>
        </details>
        {canTest && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isTest} onChange={(e) => setIsTest(e.target.checked)} className="accent-brown" /> Venta de prueba (no cuenta en finanzas)
          </label>
        )}
        <Button type="button" size="lg" className="w-full" onClick={pay} disabled={!canPay || paying}>
          {paying ? "Cobrando…" : `Cobrar ${soles(total)}`}
        </Button>
        {msg && (
          <p role={msg.ok ? "status" : "alert"} className={`reveal text-sm ${msg.ok ? "text-status-ok" : "text-status-error"}`}>
            {msg.text}
            {msg.number && <> · <Link href={`/admin/caja/ticket/${msg.number}`} className="underline underline-offset-4">Ver comprobante</Link></>}
          </p>
        )}
      </aside>
    </div>
  );
}

export function OpenSessionForm({ locations }: { locations: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(openSession, idle);
  return (
    <form action={action} className="grid max-w-xl gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
      <label className="text-xs text-ink-muted">Ubicación
        <select name="location" className={input}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      </label>
      <label className="text-xs text-ink-muted">Efectivo inicial
        <input name="opening" inputMode="decimal" placeholder="0.00" className={input} />
      </label>
      <Button type="submit" size="lg" disabled={pending}>Abrir caja</Button>
      <div className="sm:col-span-3"><Status state={state} /></div>
    </form>
  );
}

export function CashAdjustForm({ sessionId }: { sessionId: string }) {
  const [state, action, pending] = useActionState(cashAdjust, idle);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="session" value={sessionId} />
      <div className="flex gap-2">
        <select name="direction" className="h-11 rounded-xs border border-beige bg-warm-white px-2 text-sm">
          <option value="in">Ingreso</option><option value="out">Retiro</option>
        </select>
        <input name="amount" inputMode="decimal" placeholder="0.00" required className="h-11 w-28 rounded-xs border border-beige bg-warm-white px-3 text-sm" />
      </div>
      <input name="note" required minLength={3} maxLength={300} placeholder="Motivo (por ejemplo: sencillo, pago de flete)" className="h-11 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm" />
      <Button type="submit" variant="secondary" disabled={pending}>Registrar</Button>
      <Status state={state} />
    </form>
  );
}

export function CloseSessionForm({ sessionId, expected }: { sessionId: string; expected: number }) {
  const [state, action, pending] = useActionState(closeSession, idle);
  const [counted, setCounted] = useState("");
  const diff = counted === "" ? null : (parseMoney(counted) ?? 0) - expected;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="session" value={sessionId} />
      <p className="text-sm">Efectivo esperado: <strong className="tabular-nums">{soles(expected)}</strong></p>
      <input name="counted" value={counted} onChange={(e) => setCounted(e.target.value)} inputMode="decimal" placeholder="Efectivo contado" required
        className="h-11 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm" />
      {diff != null && diff !== 0 && <p className="text-sm text-status-warn">Diferencia: {diff > 0 ? "+" : "−"}{soles(Math.abs(diff))}. Explica el motivo.</p>}
      <input name="note" maxLength={500} placeholder="Nota (obligatoria si hay diferencia)" className="h-11 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm" />
      <Button type="submit" disabled={pending}>Cerrar caja</Button>
      <Status state={state} />
    </form>
  );
}

export function VoidSaleForm({ orderId }: { orderId: string }) {
  const [state, action, pending] = useActionState(voidSale, idle);
  const [open, setOpen] = useState(false);
  if (state.status === "ok") return <Status state={state} />;
  return open ? (
    <form action={action} className="mt-2 flex flex-wrap gap-2">
      <input type="hidden" name="order" value={orderId} />
      <input name="reason" required minLength={3} maxLength={200} placeholder="Motivo" className="h-9 min-w-0 flex-1 rounded-xs border border-beige bg-warm-white px-2 text-sm" />
      <button type="submit" disabled={pending} className="text-sm font-semibold text-status-error">Anular</button>
      <button type="button" onClick={() => setOpen(false)} className="text-sm text-ink-muted">No</button>
      <Status state={state} />
    </form>
  ) : (
    <button type="button" onClick={() => setOpen(true)} className="text-xs text-ink-muted hover:text-status-error">Anular</button>
  );
}
