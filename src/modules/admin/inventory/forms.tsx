"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { closeCount, saveCount, saveLocation, startCount, transferStock } from "./actions";
import { LOCATION_KIND } from "./labels";

const idle: ActionState = { status: "idle" };
const input = "mt-1 h-11 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";
type Loc = { id: string; name: string };

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o?: { formats?: string[] }) => Detector;

/**
 * Lee un código de barras o QR con la cámara (navegadores con BarcodeDetector, como Chrome en Android).
 * Un lector USB o Bluetooth no necesita esto: escribe el código en el campo como un teclado.
 */
export function CameraScanner({ onCode }: { onCode: (code: string) => void }) {
  const [supported, setSupported] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onCode);
  useEffect(() => { handler.current = onCode; }, [onCode]);

  useEffect(() => {
    // Se comprueba en el navegador, después de montar, para no romper el render del servidor.
    const id = requestAnimationFrame(() => setSupported("BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const Ctor = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
        const detector = new Ctor();
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const codes = await detector.detect(video.current);
            if (codes[0]?.rawValue) { handler.current(codes[0].rawValue); setOpen(false); return; }
          } catch { /* fotograma no listo */ }
          timer = window.setTimeout(tick, 250);
        };
        tick();
      } catch {
        setError("No se pudo abrir la cámara. Revisa el permiso del navegador.");
        setOpen(false);
      }
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  if (!supported) return null;
  return (
    <div>
      <Button type="button" variant="ghost" onClick={() => { setError(null); setOpen((o) => !o); }}>
        {open ? "Cerrar cámara" : "Escanear con la cámara"}
      </Button>
      {open && (
        <div className="reveal mt-3 overflow-hidden rounded-xs border border-wood">
          <video ref={video} muted playsInline className="aspect-video w-full max-w-md bg-ink object-cover" />
          <p className="px-3 py-2 text-xs text-ink-muted">Apunta al código de barras o QR de la etiqueta.</p>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-status-error">{error}</p>}
    </div>
  );
}

/** Buscador de existencias que acepta lector de códigos o la cámara. */
export function StockSearch({ q, location, alerts, locations }: { q: string; location: string; alerts: boolean; locations: Loc[] }) {
  const form = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const onCode = (code: string) => {
    if (!field.current || !form.current) return;
    field.current.value = code;
    form.current.requestSubmit();
  };
  return (
    <div className="mb-8 space-y-3">
      <form ref={form} method="get" className="flex flex-wrap items-end gap-3">
        <label className="min-w-0 flex-1 text-xs text-ink-muted sm:max-w-sm">Producto, SKU o código de barras
          <input ref={field} name="q" defaultValue={q} autoFocus placeholder="Escribe o escanea" className={input} />
        </label>
        <label className="text-xs text-ink-muted">Ubicación
          <select name="ubicacion" defaultValue={location} className={input}>
            <option value="">Todas</option>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <label className="flex h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="alertas" value="1" defaultChecked={alerts} className="accent-brown" /> Solo stock bajo
        </label>
        <Button type="submit" variant="secondary">Buscar</Button>
      </form>
      <CameraScanner onCode={onCode} />
    </div>
  );
}

export function TransferForm({ locations }: { locations: Loc[] }) {
  const [state, action, pending] = useActionState(transferStock, idle);
  const code = useRef<HTMLInputElement>(null);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_6rem_1.4fr_auto] lg:items-end">
      <label className="text-xs text-ink-muted">SKU o código
        <input ref={code} name="code" required className={input} />
      </label>
      <label className="text-xs text-ink-muted">Desde
        <select name="from" required defaultValue={locations[0]?.id} className={input}>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-muted">Hacia
        <select name="to" required defaultValue={locations[1]?.id} className={input}>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-muted">Cantidad
        <input name="quantity" type="number" min={1} defaultValue={1} required className={input} />
      </label>
      <label className="text-xs text-ink-muted">Motivo (opcional)
        <input name="reason" maxLength={300} className={input} />
      </label>
      <Button type="submit" disabled={pending}>{pending ? "Moviendo…" : "Transferir"}</Button>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-6">
        <CameraScanner onCode={(c) => { if (code.current) code.current.value = c; }} />
        <Status state={state} />
      </div>
    </form>
  );
}

export function StartCountForm({ locations }: { locations: Loc[] }) {
  const [state, action, pending] = useActionState(startCount, idle);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
      <label className="text-xs text-ink-muted">Ubicación
        <select name="location" required className={input}>
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-muted">Nota (opcional)
        <input name="note" maxLength={300} placeholder="Por ejemplo: conteo de fin de mes" className={input} />
      </label>
      <Button type="submit" disabled={pending}>Empezar conteo</Button>
      <div className="sm:col-span-3"><Status state={state} /></div>
    </form>
  );
}

type CountItem = { variant_id: string; label: string; sku: string; barcode: string | null; expected: number; counted: number | null };

/** Hoja de conteo: se escribe lo que hay físicamente. Un lector de códigos lleva al producto y suma 1. */
export function CountSheet({ countId, items }: { countId: string; items: CountItem[] }) {
  const [state, action, pending] = useActionState(saveCount, idle);
  const [values, setValues] = useState<Record<string, string>>(
    () => Object.fromEntries(items.filter((i) => i.counted != null).map((i) => [i.variant_id, String(i.counted)])),
  );
  const [flash, setFlash] = useState<string | null>(null);
  const [miss, setMiss] = useState<string | null>(null);
  const scan = useRef<HTMLInputElement>(null);

  const bump = (raw: string) => {
    const code = raw.trim().toLowerCase();
    const it = items.find((i) => i.sku.toLowerCase() === code || i.barcode === raw.trim());
    if (!it) { setMiss(raw.trim()); return; }
    setMiss(null);
    setValues((v) => ({ ...v, [it.variant_id]: String((Number(v[it.variant_id]) || 0) + 1) }));
    setFlash(it.variant_id);
    document.getElementById(`c_${it.variant_id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const done = items.filter((i) => (values[i.variant_id] ?? "") !== "").length;

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="id" value={countId} />
      <div className="flex flex-wrap items-end gap-4 border border-beige bg-cream p-4">
        <label className="min-w-0 flex-1 text-xs text-ink-muted sm:max-w-sm">Escanear (suma 1 por lectura)
          <input ref={scan} placeholder="SKU o código de barras" className={input}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              bump(e.currentTarget.value);
              e.currentTarget.value = "";
            }} />
        </label>
        <CameraScanner onCode={bump} />
        {miss && <p role="alert" className="text-sm text-status-error">El código {miss} no está en esta lista.</p>}
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-ink-muted">
          <tr><th className="py-2 font-normal">Producto</th><th className="py-2 font-normal">En sistema</th><th className="py-2 font-normal">Contado</th><th className="py-2 font-normal">Diferencia</th></tr>
        </thead>
        <tbody className="divide-y divide-beige border-y border-beige">
          {items.map((i) => {
            const raw = values[i.variant_id] ?? "";
            const diff = raw === "" ? null : Number(raw) - i.expected;
            return (
              <tr key={i.variant_id} className={`transition-colors duration-700 ${flash === i.variant_id ? "bg-cream" : ""}`}>
                <td className="py-2 pr-3">{i.label}<span className="block text-xs text-ink-muted">{i.sku}</span></td>
                <td className="py-2">{i.expected}</td>
                <td className="py-2">
                  <input id={`c_${i.variant_id}`} name={`c_${i.variant_id}`} type="number" min={0} inputMode="numeric" value={raw}
                    onChange={(e) => setValues((v) => ({ ...v, [i.variant_id]: e.target.value }))}
                    aria-label={`Contado de ${i.label}`} className="h-10 w-24 rounded-xs border border-beige bg-warm-white px-2" />
                </td>
                <td className={`py-2 ${diff == null || diff === 0 ? "text-ink-muted" : diff < 0 ? "text-status-error" : "text-status-ok"}`}>
                  {diff == null ? "—" : diff > 0 ? `+${diff}` : diff}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="sticky bottom-4 flex flex-wrap items-center gap-4 border border-beige bg-warm-white/95 px-5 py-4 shadow-sm backdrop-blur">
        <span className="text-sm text-ink-muted">{done} de {items.length} contados</span>
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar avance"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function CloseCountForm({ countId, canApply }: { countId: string; canApply: boolean }) {
  const [state, action, pending] = useActionState(closeCount, idle);
  const [confirm, setConfirm] = useState<"apply" | "cancel" | null>(null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={countId} />
      {confirm ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm">{confirm === "apply" ? "El stock quedará igual a lo contado. ¿Seguro?" : "Se descarta lo contado. ¿Seguro?"}</span>
          <Button type="submit" name="command" value={confirm} disabled={pending}>Sí, {confirm === "apply" ? "aplicar" : "cancelar conteo"}</Button>
          <Button type="button" variant="ghost" onClick={() => setConfirm(null)}>No</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {canApply && <Button type="button" onClick={() => setConfirm("apply")}>Aplicar al stock</Button>}
          <Button type="button" variant="ghost" onClick={() => setConfirm("cancel")}>Cancelar conteo</Button>
        </div>
      )}
      {!canApply && <p className="text-xs text-ink-muted">Para aplicarlo al stock hace falta el permiso de ajustes de inventario. Guarda tu avance y avisa al encargado.</p>}
      <Status state={state} />
    </form>
  );
}

type LocationRow = { id: string; code: string; name: string; kind: string; sells_online: boolean; sells_pos: boolean; is_active: boolean };

export function LocationForm({ l }: { l?: LocationRow }) {
  const [state, action, pending] = useActionState(saveLocation, idle);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[8rem_1fr_9rem] sm:items-end">
      {l && <input type="hidden" name="id" value={l.id} />}
      <label className="text-xs text-ink-muted">Código<input name="code" required defaultValue={l?.code} maxLength={20} placeholder="TALLER" className={`${input} uppercase`} /></label>
      <label className="text-xs text-ink-muted">Nombre<input name="name" required defaultValue={l?.name} maxLength={120} placeholder="Taller de Pisac" className={input} /></label>
      <label className="text-xs text-ink-muted">Tipo
        <select name="kind" defaultValue={l?.kind ?? "store"} className={input}>
          {Object.entries(LOCATION_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-5 text-sm sm:col-span-3">
        <label className="flex items-center gap-2"><input type="checkbox" name="sellsOnline" defaultChecked={l?.sells_online ?? true} className="accent-brown" /> Su stock se vende en la web</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="sellsPos" defaultChecked={l?.sells_pos ?? true} className="accent-brown" /> Vende en caja</label>
        {l && <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={l.is_active} className="accent-brown" /> Activa</label>}
        <Button type="submit" variant={l ? "secondary" : "primary"} disabled={pending}>{l ? "Guardar" : "Crear ubicación"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}
