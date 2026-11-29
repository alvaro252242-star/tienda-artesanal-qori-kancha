"use client";

import { createContext, Suspense, use, useContext, useSyncExternalStore } from "react";
import { formatMoney } from "@/lib/format";

/**
 * Precios de referencia en dólares. El cobro siempre es en soles: aquí solo se muestra
 * un aproximado con el tipo de cambio que fija el dueño, si el cliente lo pide.
 */
type Ctx = { rate: Promise<number | null>; usd: boolean; setUsd: (v: boolean) => void };
const NONE = Promise.resolve(null);
const CurrencyContext = createContext<Ctx>({ rate: NONE, usd: false, setUsd: () => {} });
const KEY = "qk_moneda";

function read() {
  try {
    return localStorage.getItem(KEY) === "USD";
  } catch {
    return false; // almacenamiento bloqueado: se queda en soles
  }
}
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(KEY, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(KEY, cb);
  };
}

export function CurrencyProvider({ rate, children }: { rate: Promise<number | null>; children: React.ReactNode }) {
  const usd = useSyncExternalStore(subscribe, read, () => false);
  const setUsd = (v: boolean) => {
    try {
      localStorage.setItem(KEY, v ? "USD" : "PEN");
    } catch {
      /* sin almacenamiento */
    }
    window.dispatchEvent(new Event(KEY));
  };
  return <CurrencyContext.Provider value={{ rate, usd, setUsd }}>{children}</CurrencyContext.Provider>;
}

/** "≈ US$ 32.00" junto a un precio en soles, solo si el cliente eligió ver dólares. */
export function ApproxUsd(props: { cents: number; currency: string; className?: string }) {
  const { usd } = useContext(CurrencyContext);
  if (!usd || props.currency !== "PEN") return null;
  return <Suspense fallback={null}><Approx {...props} /></Suspense>;
}

function Approx({ cents, className = "" }: { cents: number; currency: string; className?: string }) {
  const rate = use(useContext(CurrencyContext).rate);
  if (!rate) return null;
  return <span className={`text-sm text-ink-muted ${className}`}>≈ {formatMoney(Math.round(cents / rate), "USD")}</span>;
}

export function CurrencySwitch() {
  return <Suspense fallback={null}><Switch /></Suspense>;
}

function Switch() {
  const { rate: ratePromise, usd, setUsd } = useContext(CurrencyContext);
  const rate = use(ratePromise);
  if (!rate) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Moneda de referencia">
      <span className="text-beige">Ver precios en</span>
      {([false, true] as const).map((v) => (
        <button key={String(v)} type="button" onClick={() => setUsd(v)} aria-pressed={usd === v}
          className={`border px-2 py-0.5 transition-colors ${usd === v ? "border-warm-white text-warm-white" : "border-transparent text-beige hover:text-warm-white"}`}>
          {v ? "US$" : "S/"}
        </button>
      ))}
      {usd && <span className="text-xs text-beige">Referencial (S/ {rate.toFixed(2)} por dólar). Se cobra en soles.</span>}
    </div>
  );
}
