"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { publishOriginal, registerOriginal, registerSpin, reviewAiJob, runAiEdit } from "./actions";
import { AI_MAX_MB, AI_OPERATIONS, AI_STATUS, type AiOperation, ORIGINAL_MAX_MB, ORIGINAL_TYPES, SPIN_MAX_FRAMES, SPIN_MIN_FRAMES } from "./labels";

export type OriginalPhoto = { id: string; url: string | null; sizeMb: number | null; createdAt: string };
export type AiJob = {
  id: string; sourceId: string; operation: AiOperation; instructions: string | null; status: keyof typeof AI_STATUS;
  error: string | null; resultUrl: string | null; sourceUrl: string | null; createdAt: string;
};

function imageSize(file: File) {
  return new Promise<{ width: number; height: number }>((resolve) => {
    const img = new window.Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = URL.createObjectURL(file);
  });
}
const extOf = (type: string) => (type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg");

export function OriginalUploader({ productId }: { productId: string }) {
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const supabase = createClient();
    const log: string[] = [];
    for (const file of Array.from(files).slice(0, 10)) {
      if (!ORIGINAL_TYPES.includes(file.type) || file.size > ORIGINAL_MAX_MB * 1024 * 1024) {
        log.push(`${file.name}: usa JPG, PNG o WEBP de hasta ${ORIGINAL_MAX_MB} MB`);
        continue;
      }
      const size = await imageSize(file);
      const path = `products/${productId}/${crypto.randomUUID()}.${extOf(file.type)}`;
      const up = await supabase.storage.from("originals").upload(path, file, { contentType: file.type });
      if (up.error) {
        log.push(`${file.name}: no se pudo subir`);
        continue;
      }
      const res = await registerOriginal(productId, path, size);
      log.push(res.ok ? `${file.name}: guardada como original` : `${file.name}: ${res.message}`);
    }
    setMessages(log);
    setBusy(false);
  }

  return (
    <div>
      <label className={`inline-flex h-11 cursor-pointer items-center border border-ink px-6 text-xs font-semibold tracking-[0.16em] uppercase transition-colors hover:bg-ink hover:text-warm-white ${busy ? "opacity-50" : ""}`}>
        {busy ? "Subiendo…" : "Subir originales"}
        <input type="file" accept={ORIGINAL_TYPES.join(",")} multiple disabled={busy} className="sr-only" onChange={(e) => upload(e.target.files)} />
      </label>
      <p className="mt-2 text-xs text-ink-muted">Fotos tal como salen de la cámara (hasta {ORIGINAL_MAX_MB} MB). Se guardan privadas y nunca se modifican.</p>
      {messages.length > 0 && <ul className="mt-2 text-sm" aria-live="polite">{messages.map((m) => <li key={m}>{m}</li>)}</ul>}
    </div>
  );
}

function PublishOriginalButton({ imageId }: { imageId: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(publishOriginal, { status: "idle" });
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="imageId" value={imageId} />
      <Button type="submit" variant="ghost" disabled={pending} className="h-9 px-3">{pending ? "Copiando…" : "Usar tal cual"}</Button>
      <Status state={state} />
    </form>
  );
}

function AiEditForm({ imageId, tooBig }: { imageId: string; tooBig: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(runAiEdit, { status: "idle" });
  const [op, setOp] = useState<AiOperation>("white_background");
  if (tooBig) return <p className="text-xs text-ink-muted">Para editar con IA sube una versión de hasta {AI_MAX_MB} MB.</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="imageId" value={imageId} />
      <fieldset className="space-y-1.5" disabled={pending}>
        <legend className="text-xs text-ink-muted">Editar con IA</legend>
        {(Object.keys(AI_OPERATIONS) as AiOperation[]).map((k) => (
          <label key={k} className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="radio" name="operation" value={k} checked={op === k} onChange={() => setOp(k)} className="mt-1 accent-brown" />
            <span>{AI_OPERATIONS[k].label}<span className="block text-xs text-ink-muted">{AI_OPERATIONS[k].hint}</span></span>
          </label>
        ))}
        {op === "custom" && (
          <textarea name="instructions" required minLength={5} maxLength={500} rows={2} placeholder="¿Qué cambio quieres?"
            className="mt-1 w-full rounded-xs border border-beige bg-warm-white px-3 py-2 text-sm" />
        )}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} className="h-9 px-4">{pending ? "La IA está trabajando…" : "Crear propuesta"}</Button>
        <Status state={state} />
      </div>
      {pending && <p className="animate-pulse text-xs text-ink-muted">Puede tardar hasta un minuto. No cierres esta página.</p>}
    </form>
  );
}

export function OriginalsPanel({ originals, canManage, canAi, aiEnabled }: {
  originals: OriginalPhoto[]; canManage: boolean; canAi: boolean; aiEnabled: boolean;
}) {
  if (originals.length === 0) return <p className="text-sm text-ink-muted">Aún no hay originales. Súbelos y desde aquí los pasas a la tienda o los retocas con IA.</p>;
  return (
    <>
      {canAi && !aiEnabled && (
        <p className="mb-4 border-l-2 border-status-warn bg-cream px-4 py-3 text-sm">El editor IA se activa al publicar la web en Vercel (usa el AI Gateway de tu cuenta).</p>
      )}
      <ul className="grid gap-6 sm:grid-cols-2">
        {originals.map((o) => (
          <li key={o.id} className="grid grid-cols-[7rem_1fr] gap-4 border border-beige p-3">
            <div className="aspect-square overflow-hidden bg-cream">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {o.url && <img src={o.url} alt="Foto original" className="size-full object-cover" />}
            </div>
            <div className="space-y-3">
              <p className="text-xs text-ink-muted">Original{o.sizeMb != null ? ` · ${o.sizeMb.toFixed(1)} MB` : ""}</p>
              {canManage && <PublishOriginalButton imageId={o.id} />}
              {canAi && aiEnabled && <AiEditForm imageId={o.id} tooBig={(o.sizeMb ?? 0) > AI_MAX_MB} />}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function ReviewForm({ job, productName }: { job: AiJob; productName: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(reviewAiJob, { status: "idle" });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="jobId" value={job.id} />
      <label className="block text-xs text-ink-muted">
        Descripción de la foto
        <input name="alt" defaultValue={productName} maxLength={200} className="mt-1 h-9 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm text-ink" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" name="decision" value="approve" disabled={pending} className="h-9 px-4">Aprobar y publicar</Button>
        <Button type="submit" name="decision" value="reject" variant="ghost" disabled={pending} className="h-9 px-3">Descartar</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function AiJobsPanel({ jobs, canManage, productName }: { jobs: AiJob[]; canManage: boolean; productName: string }) {
  const pending = jobs.filter((j) => j.status === "ready" || j.status === "processing" || j.status === "failed");
  const done = jobs.filter((j) => j.status === "approved" || j.status === "rejected");
  if (jobs.length === 0) return null;
  return (
    <div className="space-y-6">
      {pending.map((j) => (
        <article key={j.id} className="border border-beige p-4">
          <p className="text-sm">
            <strong>{AI_OPERATIONS[j.operation]?.label ?? j.operation}</strong>
            <span className={`ml-2 text-xs ${j.status === "failed" ? "text-status-error" : "text-ink-muted"}`}>{AI_STATUS[j.status]}</span>
          </p>
          {j.instructions && <p className="mt-1 text-xs text-ink-muted">“{j.instructions}”</p>}
          {j.status === "failed" && j.error && <p className="mt-2 text-sm text-status-error">{j.error}</p>}
          {j.status === "ready" && (
            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr_16rem]">
              <figure>
                <div className="aspect-square overflow-hidden bg-cream">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {j.sourceUrl && <img src={j.sourceUrl} alt="Original" className="size-full object-contain" />}
                </div>
                <figcaption className="mt-1 text-xs text-ink-muted">Original</figcaption>
              </figure>
              <figure>
                <div className="aspect-square overflow-hidden bg-cream">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {j.resultUrl && <img src={j.resultUrl} alt="Propuesta de la IA" className="size-full object-contain" />}
                </div>
                <figcaption className="mt-1 text-xs text-ink-muted">Propuesta IA: revisa que la pieza sea idéntica (forma, color, detalles).</figcaption>
              </figure>
              {canManage ? <ReviewForm job={j} productName={productName} /> : <p className="text-sm text-ink-muted">Una persona con permiso de catálogo debe aprobarla.</p>}
            </div>
          )}
        </article>
      ))}
      {done.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-brown">Historial del editor ({done.length})</summary>
          <ul className="mt-3 space-y-1 text-sm">
            {done.map((j) => (
              <li key={j.id}>{new Date(j.createdAt).toLocaleDateString("es-PE")} · {AI_OPERATIONS[j.operation]?.label ?? j.operation} · {AI_STATUS[j.status]}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function SpinUploader({ productId, current }: { productId: string; current: number }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    const files = Array.from(list).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (files.length < SPIN_MIN_FRAMES || files.length > SPIN_MAX_FRAMES) {
      setMsg(`Elige entre ${SPIN_MIN_FRAMES} y ${SPIN_MAX_FRAMES} fotos de la misma vuelta`);
      return;
    }
    if (files.some((f) => !ORIGINAL_TYPES.includes(f.type) || f.size > 10 * 1024 * 1024)) {
      setMsg("Usa JPG, PNG o WEBP de hasta 10 MB cada una");
      return;
    }
    setBusy(true);
    setMsg(`Subiendo 0 de ${files.length}…`);
    const supabase = createClient();
    const batch = crypto.randomUUID().slice(0, 8);
    const paths: string[] = [];
    for (const [i, f] of files.entries()) {
      const path = `products/${productId}/360/${batch}-${String(i).padStart(3, "0")}.${extOf(f.type)}`;
      const up = await supabase.storage.from("catalog").upload(path, f, { contentType: f.type, cacheControl: "31536000" });
      if (up.error) {
        if (paths.length) await supabase.storage.from("catalog").remove(paths);
        setMsg(`No se pudo subir ${f.name}; no se cambió nada`);
        setBusy(false);
        return;
      }
      paths.push(path);
      setMsg(`Subiendo ${i + 1} de ${files.length}…`);
    }
    const res = await registerSpin(productId, paths);
    if (!res.ok) await supabase.storage.from("catalog").remove(paths);
    setMsg(res.ok ? "Vista 360 lista" : res.message ?? "No se pudo guardar");
    setBusy(false);
  }

  return (
    <div>
      <label className={`inline-flex h-11 cursor-pointer items-center border border-ink px-6 text-xs font-semibold tracking-[0.16em] uppercase transition-colors hover:bg-ink hover:text-warm-white ${busy ? "opacity-50" : ""}`}>
        {busy ? "Subiendo…" : current > 0 ? "Reemplazar vista 360" : "Subir fotos 360"}
        <input type="file" accept={ORIGINAL_TYPES.join(",")} multiple disabled={busy} className="sr-only" onChange={(e) => upload(e.target.files)} />
      </label>
      <p className="mt-2 text-xs text-ink-muted">
        Fotos reales tomadas girando la pieza ({SPIN_MIN_FRAMES} a {SPIN_MAX_FRAMES}, mismo encuadre y luz). Se ordenan por nombre de archivo.
      </p>
      {msg && <p className="mt-2 text-sm" aria-live="polite">{msg}</p>}
    </div>
  );
}
