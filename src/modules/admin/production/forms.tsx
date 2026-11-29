"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { CameraScanner } from "../inventory/forms";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { addProductionUpdate, approveProduction, changeProductionStatus, createProduction, saveProductionCost } from "./actions";
import { PRODUCTION_NEXT, type ProductionStatus } from "./labels";

const idle: ActionState = { status: "idle" };
const input = "mt-1 h-11 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type Opt = { id: string; label: string };

export function NewProductionForm({ locations, requests, team }: { locations: Opt[]; requests: Opt[]; team: Opt[] }) {
  const [state, action, pending] = useActionState(createProduction, idle);
  const [kind, setKind] = useState<"stock" | "custom">(requests.length ? "custom" : "stock");
  const code = useRef<HTMLInputElement>(null);
  return (
    <form action={action} className="space-y-5">
      <fieldset className="flex flex-wrap gap-2" aria-label="Qué se produce">
        {([["stock", "Reponer un producto del catálogo"], ["custom", "Fabricar un pedido personalizado"]] as const).map(([k, l]) => (
          <label key={k} className={`cursor-pointer rounded-xs border px-4 py-2 text-sm transition-colors ${kind === k ? "border-brown bg-cream" : "border-beige hover:border-wood"}`}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="sr-only" />{l}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-xs text-ink-muted sm:col-span-2">Qué se va a producir
          <input name="title" required maxLength={200} placeholder="Por ejemplo: 12 tazas esmaltadas color terracota" className={input} />
        </label>
        {kind === "stock" ? (
          <>
            <label className="text-xs text-ink-muted">SKU o código del producto
              <input ref={code} name="code" required className={input} />
            </label>
            <label className="text-xs text-ink-muted">Al terminar entra a
              <select name="location" required className={input}>{locations.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
            </label>
            <div className="sm:col-span-2"><CameraScanner onCode={(c) => { if (code.current) code.current.value = c; }} /></div>
          </>
        ) : requests.length ? (
          <label className="text-xs text-ink-muted sm:col-span-2">Pedido personalizado (aprobado, con anticipo verificado)
            <select name="request" required className={input}>{requests.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>
          </label>
        ) : (
          <p className="text-sm text-ink-muted sm:col-span-2">No hay pedidos personalizados aprobados esperando producción.</p>
        )}
        <label className="text-xs text-ink-muted">Cantidad
          <input name="quantity" type="number" min={1} defaultValue={1} required className={input} />
        </label>
        <label className="text-xs text-ink-muted">Fecha objetivo (opcional)
          <input name="due" type="date" className={input} />
        </label>
        <label className="text-xs text-ink-muted">Artesano a cargo (opcional)
          <select name="assigned" defaultValue="" className={input}>
            <option value="">Sin asignar</option>
            {team.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label className="text-xs text-ink-muted">Notas (opcional)
          <input name="notes" maxLength={2000} placeholder="Materiales, medidas, cuidados" className={input} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={pending || (kind === "custom" && !requests.length)}>{pending ? "Creando…" : "Crear orden"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function ProductionStatusForm({ id, status }: { id: string; status: ProductionStatus }) {
  const [state, action, pending] = useActionState(changeProductionStatus, idle);
  const [cancel, setCancel] = useState(false);
  const next = PRODUCTION_NEXT[status];
  if (status === "done" || status === "cancelled") return null;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="block text-xs text-ink-muted">Nota (opcional)
        <input name="note" maxLength={2000} className={input} />
      </label>
      <div className="flex flex-wrap gap-3">
        {next.map((n) => <Button key={n.to} type="submit" name="status" value={n.to} variant={n.to === "in_progress" && status === "quality_check" ? "secondary" : "primary"} disabled={pending}>{n.label}</Button>)}
        {cancel
          ? <Button type="submit" name="status" value="cancelled" variant="secondary" disabled={pending}>Sí, cancelar la orden</Button>
          : <Button type="button" variant="ghost" onClick={() => setCancel(true)}>Cancelar orden</Button>}
      </div>
      <Status state={state} />
    </form>
  );
}

export function ApproveProductionForm({ id, quantity, stock }: { id: string; quantity: number; stock: boolean }) {
  const [state, action, pending] = useActionState(approveProduction, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="block text-xs text-ink-muted">Piezas que pasaron el control
        <input name="quantity" type="number" min={0} max={quantity} defaultValue={quantity} required className={`${input} max-w-32`} />
      </label>
      <p className="text-xs text-ink-muted">{stock ? "Esas piezas entran al stock y la orden queda terminada." : "La orden queda terminada y el pedido personalizado pasa a terminado."}</p>
      <Button type="submit" disabled={pending}>{pending ? "Aprobando…" : "Aprobar"}</Button>
      <Status state={state} />
    </form>
  );
}

export function ProductionCostForm({ id, cost }: { id: string; cost: string }) {
  const [state, action, pending] = useActionState(saveProductionCost, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <label className="block text-xs text-ink-muted">Costo total (materiales y mano de obra)
        <input name="cost" inputMode="decimal" defaultValue={cost} placeholder="0.00" required className={input} />
      </label>
      <Button type="submit" variant="secondary" disabled={pending}>Guardar costo</Button>
      <Status state={state} />
    </form>
  );
}

/** Avance del taller: comentario y/o foto. En pedidos personalizados se puede compartir con el cliente. */
export function ProductionUpdateForm({ id, folder, canShare }: { id: string; folder: string; canShare: boolean }) {
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [share, setShare] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  const submit = () => start(async () => {
    setMsg(null);
    let path: string | null = null;
    if (file) {
      if (!IMAGE_TYPES.includes(file.type) || file.size > 10 * 1024 * 1024) { setMsg({ ok: false, text: "Usa una foto JPG, PNG o WEBP de hasta 10 MB" }); return; }
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      path = `${folder}${crypto.randomUUID()}.${ext}`;
      const up = await createClient().storage.from("production").upload(path, file, { contentType: file.type });
      if (up.error) { setMsg({ ok: false, text: "No se pudo subir la foto" }); return; }
    }
    if (!path && !body.trim()) { setMsg({ ok: false, text: "Escribe un comentario o elige una foto" }); return; }
    const r = await addProductionUpdate(id, body, path, share);
    setMsg({ ok: r.ok, text: r.message });
    if (r.ok) { setBody(""); setFile(null); setShare(false); if (fileInput.current) fileInput.current.value = ""; }
  });

  return (
    <div className="space-y-3 border border-beige p-5">
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} rows={2} placeholder="¿Cómo va la pieza?"
        className="block w-full rounded-xs border border-beige bg-warm-white px-3 py-2 text-sm" />
      <div className="flex flex-wrap items-center gap-4">
        <label className="inline-flex h-10 cursor-pointer items-center border border-ink px-4 text-xs font-semibold tracking-[0.16em] uppercase transition-colors hover:bg-ink hover:text-warm-white">
          {file ? "Cambiar foto" : "Agregar foto"}
          <input ref={fileInput} type="file" accept={IMAGE_TYPES.join(",")} capture="environment" className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        {file && <span className="max-w-48 truncate text-sm text-ink-muted">{file.name}</span>}
        {canShare && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="accent-brown" /> Mostrar al cliente
          </label>
        )}
        <Button type="button" onClick={submit} disabled={pending}>{pending ? "Guardando…" : "Publicar avance"}</Button>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-status-ok" : "text-status-error"}`}>{msg.text}</p>}
    </div>
  );
}
