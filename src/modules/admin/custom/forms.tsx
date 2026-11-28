"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import {
  changeCustomStatus, createProposal, registerProposalImage, removeProposalImage, saveQuote, sendCustomMessage, sendProposal, sendQuote,
} from "./actions";

const idle: ActionState = { status: "idle" };
const input = "mt-1 h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";
const area = "mt-1 w-full rounded-xs border border-beige bg-warm-white px-3 py-2 text-sm";

const STATUS_BUTTON: Record<string, string> = {
  in_review: "Pasar a revisión", in_production: "Iniciar producción", quality_check: "Control de calidad",
  finished: "Marcar terminada", preparing_shipment: "Preparando envío", shipped: "Marcar enviada",
  delivered: "Marcar entregada", cancelled: "Cancelar solicitud",
};

export function CustomStatusForm({ requestId, next }: { requestId: string; next: string[] }) {
  const [state, action, pending] = useActionState(changeCustomStatus, idle);
  if (next.length === 0) return <p className="text-sm text-ink-muted">No hay cambios de estado manuales en este paso.</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input name="note" placeholder="Nota opcional para el historial" className={input} />
      <div className="flex flex-wrap gap-2">
        {next.map((s) => (
          <Button key={s} type="submit" name="status" value={s} disabled={pending} variant={s === "cancelled" ? "ghost" : "secondary"}>
            {STATUS_BUTTON[s] ?? s}
          </Button>
        ))}
      </div>
      <Status state={state} />
    </form>
  );
}

export function CustomMessageForm({ requestId, canAskInfo }: { requestId: string; canAskInfo: boolean }) {
  const [state, action, pending] = useActionState(sendCustomMessage, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <textarea name="body" required rows={3} maxLength={5000} placeholder="Escribe al cliente o deja una nota para el taller" className={area} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="mode" value="message" disabled={pending}>Enviar al cliente</Button>
        {canAskInfo && <Button type="submit" name="mode" value="info_request" variant="secondary" disabled={pending}>Pedir información</Button>}
        <Button type="submit" name="mode" value="internal" variant="ghost" disabled={pending}>Nota interna</Button>
      </div>
      <Status state={state} />
    </form>
  );
}

type Line = { key: number; description: string; quantity: string; price: string };

export function QuoteForm({ requestId, productKind, quantity }: { requestId: string; productKind: string; quantity: number }) {
  const [state, action, pending] = useActionState(saveQuote, idle);
  const [lines, setLines] = useState<Line[]>([{ key: 0, description: productKind, quantity: String(quantity), price: "" }]);
  const [shipping, setShipping] = useState("");
  const [deposit, setDeposit] = useState("");
  const [currency, setCurrency] = useState("PEN");
  const money = (v: string) => Number.parseFloat(v.replace(",", ".")) || 0;
  const subtotal = lines.reduce((s, l) => s + (Number.parseInt(l.quantity) || 0) * money(l.price), 0);
  const total = subtotal + money(shipping);
  const fmt = (n: number) => new Intl.NumberFormat("es-PE", { style: "currency", currency }).format(n);
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  if (state.status === "ok") return <Status state={state} />;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="space-y-2">
        {lines.map((l) => (
          <div key={l.key} className="grid grid-cols-[1fr_4.5rem_6.5rem_auto] items-end gap-2">
            <label className="text-xs text-ink-muted">Concepto
              <input name="lineDescription" value={l.description} onChange={(e) => update(l.key, { description: e.target.value })} className={input} />
            </label>
            <label className="text-xs text-ink-muted">Cant.
              <input name="lineQuantity" inputMode="numeric" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} className={input} />
            </label>
            <label className="text-xs text-ink-muted">Precio unit.
              <input name="linePrice" inputMode="decimal" placeholder="0.00" value={l.price} onChange={(e) => update(l.key, { price: e.target.value })} className={input} />
            </label>
            <button type="button" aria-label="Quitar línea" disabled={lines.length === 1}
              onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
              className="h-10 px-2 text-ink-muted hover:text-status-error disabled:opacity-30">×</button>
          </div>
        ))}
        <button type="button" className="text-sm text-brown underline-offset-4 hover:underline"
          onClick={() => setLines((ls) => [...ls, { key: Date.now(), description: "", quantity: "1", price: "" }])}>
          + Agregar línea (material extra, embalaje, grabado…)
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-ink-muted">Envío
          <input name="shipping" inputMode="decimal" placeholder="0.00" value={shipping} onChange={(e) => setShipping(e.target.value)} className={input} />
        </label>
        <label className="text-xs text-ink-muted">Anticipo para empezar
          <input name="deposit" inputMode="decimal" placeholder="0.00" value={deposit} onChange={(e) => setDeposit(e.target.value)} className={input} />
        </label>
        <label className="text-xs text-ink-muted">Días de producción
          <input name="productionDays" inputMode="numeric" required defaultValue="15" className={input} />
        </label>
        <label className="text-xs text-ink-muted">Válida hasta
          <input name="validUntil" type="date" className={input} />
        </label>
        <label className="text-xs text-ink-muted">Moneda
          <select name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={input}>
            <option value="PEN">Soles (PEN)</option>
            <option value="USD">Dólares (USD)</option>
          </select>
        </label>
      </div>
      <label className="block text-xs text-ink-muted">Condiciones
        <textarea name="terms" rows={2} placeholder="Por ejemplo: el color puede variar levemente por ser hecho a mano" className={area} />
      </label>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-beige pt-3">
        <p className="text-sm text-ink-muted">Subtotal {fmt(subtotal)} · Anticipo {fmt(money(deposit))}</p>
        <p className="font-display text-2xl">Total {fmt(total)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="send" value="1" disabled={pending}>Guardar y enviar</Button>
        <Button type="submit" name="send" value="0" variant="secondary" disabled={pending}>Guardar borrador</Button>
      </div>
      <Status state={state} />
    </form>
  );
}

export function SendQuoteButton({ requestId, quoteId }: { requestId: string; quoteId: string }) {
  const [state, action, pending] = useActionState(sendQuote, idle);
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="quoteId" value={quoteId} />
      {state.status !== "ok" && <Button type="submit" disabled={pending}>Enviar al cliente</Button>}
      <Status state={state} />
    </form>
  );
}

export function NewProposalForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(createProposal, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <textarea name="note" rows={2} maxLength={3000} placeholder="Explica el diseño al cliente (colores, medidas, acabado)" className={area} />
      <Button type="submit" variant="secondary" disabled={pending}>Crear propuesta de diseño</Button>
      <Status state={state} />
    </form>
  );
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ProposalImageUploader({ requestId, proposalId }: { requestId: string; proposalId: string }) {
  const [busy, setBusy] = useState(false);
  const [isAi, setIsAi] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const supabase = createClient();
    const log: string[] = [];
    for (const file of Array.from(files).slice(0, 8)) {
      if (!IMAGE_TYPES.includes(file.type) || file.size > 10 * 1024 * 1024) {
        log.push(`${file.name}: usa JPG, PNG o WEBP de hasta 10 MB`);
        continue;
      }
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `proposals/${requestId}/${proposalId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from("custom-requests").upload(path, file, { contentType: file.type });
      if (up.error) {
        log.push(`${file.name}: no se pudo subir`);
        continue;
      }
      const res = await registerProposalImage(requestId, proposalId, path, isAi);
      log.push(`${file.name}: ${res.message}`);
    }
    setMessages(log);
    setBusy(false);
  }

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={isAi} onChange={(e) => setIsAi(e.target.checked)} />
        Son imágenes generadas con IA (el cliente verá &quot;Representación ilustrativa&quot;)
      </label>
      <label className={`inline-flex h-10 cursor-pointer items-center border border-ink px-5 text-xs font-semibold tracking-[0.16em] uppercase hover:bg-ink hover:text-warm-white ${busy ? "opacity-50" : ""}`}>
        {busy ? "Subiendo…" : "Subir imágenes"}
        <input type="file" accept={IMAGE_TYPES.join(",")} multiple disabled={busy} className="sr-only" onChange={(e) => upload(e.target.files)} />
      </label>
      {messages.length > 0 && <ul className="text-sm" aria-live="polite">{messages.map((m) => <li key={m}>{m}</li>)}</ul>}
    </div>
  );
}

export function RemoveProposalImage({ requestId, imageId }: { requestId: string; imageId: string }) {
  const [state, action, pending] = useActionState(removeProposalImage, idle);
  return (
    <form action={action}>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="imageId" value={imageId} />
      <button type="submit" disabled={pending} className="text-xs text-status-error hover:underline">Quitar</button>
      {state.status === "error" && <Status state={state} />}
    </form>
  );
}

export function SendProposalButton({ requestId, proposalId, disabled }: { requestId: string; proposalId: string; disabled: boolean }) {
  const [state, action, pending] = useActionState(sendProposal, idle);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="proposalId" value={proposalId} />
      {state.status !== "ok" && <Button type="submit" disabled={pending || disabled}>Enviar propuesta</Button>}
      {disabled && state.status === "idle" && <span className="text-xs text-ink-muted">Sube al menos una imagen</span>}
      <Status state={state} />
    </form>
  );
}
