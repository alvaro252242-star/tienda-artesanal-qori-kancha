"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { Status } from "../admin/products/product-form";
import type { ActionState } from "../admin/utils";
import { publishVersion, saveDraft } from "./actions";
import type { BlockKey } from "./blocks";

const input = "mt-1 h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";
const area = "mt-1 w-full rounded-xs border border-beige bg-warm-white px-3 py-2 text-sm";
type Json = Record<string, unknown>;

function setIn(obj: Json, path: (string | number)[], value: unknown): Json {
  const [head, ...rest] = path;
  const copy: Json | unknown[] = Array.isArray(obj) ? [...obj] : { ...obj };
  (copy as Record<string | number, unknown>)[head] = rest.length ? setIn(((obj as Record<string | number, unknown>)[head] ?? {}) as Json, rest, value) : value;
  return copy as Json;
}
function getIn(obj: unknown, path: (string | number)[]): unknown {
  return path.reduce<unknown>((o, k) => (o == null ? o : (o as Record<string | number, unknown>)[k]), obj);
}

export function BlockEditor({ blockKey, initial, cmsBase }: { blockKey: BlockKey; initial: Json; cmsBase: string }) {
  const [c, setC] = useState<Json>(initial);
  const [state, action, pending] = useActionState<ActionState, FormData>(saveDraft, { status: "idle" });
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  const set = (path: (string | number)[], v: unknown) => setC((prev) => setIn(prev, path, v));
  const str = (path: (string | number)[]) => String(getIn(c, path) ?? "");
  const text = (path: (string | number)[], label: string, max: number, opts: { long?: boolean; placeholder?: string; span?: string } = {}) => (
    <label className={`block text-xs ${opts.span ?? ""}`}>
      {label}
      {opts.long ? (
        <textarea value={str(path)} maxLength={max} rows={3} placeholder={opts.placeholder} onChange={(e) => set(path, e.target.value)} className={area} />
      ) : (
        <input value={str(path)} maxLength={max} placeholder={opts.placeholder} onChange={(e) => set(path, e.target.value)} className={input} />
      )}
    </label>
  );
  const link = (path: (string | number)[], label: string, nullable = false) => {
    const on = getIn(c, path) != null;
    return (
      <fieldset className="grid gap-3 border border-beige p-3 sm:grid-cols-2">
        <legend className="px-1 text-xs text-ink-muted">{label}</legend>
        {nullable && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={on} onChange={(e) => set(path, e.target.checked ? { label: "", href: "/" } : null)} className="accent-brown" /> Mostrar
          </label>
        )}
        {on && (
          <>
            {text([...path, "label"], "Texto del botón", 40)}
            {text([...path, "href"], "Enlace (/ruta o https://)", 300, { placeholder: "/crea-tu-artesania" })}
          </>
        )}
      </fieldset>
    );
  };

  async function uploadImage(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setUploadMsg("Usa JPG, PNG o WEBP de hasta 10 MB");
      return;
    }
    setUploading(true);
    setUploadMsg(null);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `home/${crypto.randomUUID()}.${ext}`;
    const up = await createClient().storage.from("cms").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    setUploading(false);
    if (up.error) return setUploadMsg("No se pudo subir la imagen");
    set(["imagePath"], path);
    setUploadMsg("Imagen lista: guarda el borrador para conservarla");
  }

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="key" value={blockKey} />
      <input type="hidden" name="content" value={JSON.stringify(c)} />

      {blockKey === "announcement" && (
        <div className="space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={Boolean(c.enabled)} onChange={(e) => set(["enabled"], e.target.checked)} className="accent-brown" /> Mostrar la barra
          </label>
          {text(["text"], "Mensaje", 160, { placeholder: "Envíos a todo el Perú · Recojo gratis en tienda" })}
          {link(["link"], "Enlace (opcional)", true)}
        </div>
      )}

      {blockKey === "home_hero" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {text(["eyebrow"], "Texto pequeño superior", 60)}
          {text(["titleSmall"], "Antetítulo", 40)}
          {text(["title"], "Título", 40)}
          {text(["tagline"], "Frase", 120)}
          {text(["intro"], "Presentación", 300, { long: true, span: "sm:col-span-2" })}
          {link(["primary"], "Botón principal")}
          {link(["secondary"], "Botón secundario", true)}
          <fieldset className="space-y-3 border border-beige p-3 sm:col-span-2">
            <legend className="px-1 text-xs text-ink-muted">Imagen (opcional; sin imagen se muestran los nichos con íconos)</legend>
            {typeof c.imagePath === "string" && c.imagePath && (
              <div className="flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${cmsBase}/${c.imagePath}`} alt="" className="h-20 w-28 object-cover" />
                <button type="button" onClick={() => set(["imagePath"], null)} className="text-sm text-status-error">Quitar imagen</button>
              </div>
            )}
            <label className={`inline-flex h-10 cursor-pointer items-center border border-ink px-4 text-xs font-semibold tracking-[0.16em] uppercase hover:bg-ink hover:text-warm-white ${uploading ? "opacity-50" : ""}`}>
              {uploading ? "Subiendo…" : "Subir imagen"}
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} className="sr-only" onChange={(e) => uploadImage(e.target.files?.[0])} />
            </label>
            {uploadMsg && <p className="text-sm" aria-live="polite">{uploadMsg}</p>}
            {text(["imageAlt"], "Descripción de la imagen (para lectores de pantalla)", 160)}
          </fieldset>
        </div>
      )}

      {blockKey === "home_sections" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {text(["categoriesEyebrow"], "Categorías: texto pequeño", 40)}
          {text(["categoriesTitle"], "Categorías: título", 80)}
          {text(["latestEyebrow"], "Novedades: texto pequeño", 40)}
          {text(["latestTitle"], "Novedades: título", 80)}
        </div>
      )}

      {blockKey === "home_custom" && (
        <div className="grid gap-4 sm:grid-cols-2">
          {text(["eyebrow"], "Texto pequeño superior", 60)}
          {text(["title"], "Título", 80)}
          {text(["text"], "Texto", 400, { long: true, span: "sm:col-span-2" })}
          {link(["cta"], "Botón")}
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
            {[0, 1, 2, 3].map((i) => (
              <fieldset key={i} className="space-y-2 border border-beige p-3">
                <legend className="px-1 text-xs text-ink-muted">Paso {i + 1}</legend>
                {text(["steps", i, "title"], "Título", 60)}
                {text(["steps", i, "text"], "Texto", 200, { long: true })}
              </fieldset>
            ))}
          </div>
        </div>
      )}

      <label className="block text-xs">Nota de esta versión (opcional)<input name="note" maxLength={200} placeholder="Ej.: campaña de Navidad" className={input} /></label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || uploading}>{pending ? "Guardando…" : "Guardar borrador"}</Button>
        <Status state={state} />
      </div>
      <p className="text-xs text-ink-muted">Guardar no cambia la web: crea un borrador que puedes ver en vista previa y luego publicar o programar.</p>
    </form>
  );
}

export function PublishForm({ id, blockKey, canPublish }: { id: string; blockKey: BlockKey; canPublish: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(publishVersion, { status: "idle" });
  const [mode, setMode] = useState<"now" | "schedule">("now");
  if (!canPublish) return <p className="text-sm text-ink-muted">Una persona con permiso de publicar debe aprobar este borrador.</p>;
  if (state.status === "ok") return <Status state={state} />;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="key" value={blockKey} />
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="radio" name="mode" value="now" checked={mode === "now"} onChange={() => setMode("now")} className="accent-brown" /> Publicar ahora</label>
        <label className="flex items-center gap-2"><input type="radio" name="mode" value="schedule" checked={mode === "schedule"} onChange={() => setMode("schedule")} className="accent-brown" /> Programar</label>
      </div>
      {mode === "schedule" && (
        <label className="block text-xs">Fecha y hora (hora de Perú)<input type="datetime-local" name="at" required className={input} /></label>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>{mode === "now" ? "Publicar" : "Programar"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}
