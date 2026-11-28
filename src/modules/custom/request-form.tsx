"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { Field } from "@/components/forms/field";
import { Button, buttonClasses } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { type CustomRequestState, createCustomRequest } from "./actions";

const MAX_FILES = 5;
const MAX_BYTES = 15 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];

type Upload = { name: string; status: "pending" | "ok" | "error" };

export function CustomRequestForm({
  userId,
  categories,
  defaults,
}: {
  userId: string;
  categories: { id: string; name: string }[];
  defaults: { productKind?: string; categoryId?: string };
}) {
  const [state, action, pending] = useActionState<CustomRequestState, FormData>(createCustomRequest, { status: "idle" });
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<Upload[] | null>(null);
  const started = useRef(false);
  const e = state.fieldErrors ?? {};

  // Al crearse la solicitud, sube los archivos a su carpeta privada y los registra.
  useEffect(() => {
    if (state.status !== "created" || !state.request || started.current) return;
    started.current = true;
    const request = state.request;
    const supabase = createClient();
    setUploads(files.map((f) => ({ name: f.name, status: "pending" })));
    (async () => {
      for (const [i, file] of files.entries()) {
        const ext = (file.name.split(".").pop() ?? "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5);
        const path = `${userId}/${request.id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("custom-requests").upload(path, file, { contentType: file.type, upsert: false });
        const row = up.error
          ? up
          : await supabase.from("custom_request_attachments").insert({
              request_id: request.id,
              kind: file.type === "application/pdf" ? "design_file" : "reference_photo",
              storage_path: path,
              file_name: file.name.slice(0, 200),
              mime_type: file.type,
              size_bytes: file.size,
            });
        setUploads((u) => u?.map((x, j) => (j === i ? { ...x, status: row.error ? "error" : "ok" } : x)) ?? null);
      }
    })();
  }, [state, files, userId]);

  if (state.status === "created" && state.request) {
    const busy = uploads?.some((u) => u.status === "pending");
    return (
      <div role="status" className="space-y-4 bg-cream p-8">
        <p className="eyebrow">Solicitud {state.request.number}</p>
        <h3 className="font-display text-3xl">Recibimos tu idea</h3>
        <p className="text-ink-muted">
          La revisaremos y te responderemos en tu cuenta con preguntas o una cotización.
          Todavía no es una compra: nada se cobra hasta que apruebes la cotización.
        </p>
        {uploads && uploads.length > 0 && (
          <ul className="space-y-1 text-sm">
            {uploads.map((u) => (
              <li key={u.name}>
                {u.name}: {u.status === "pending" ? "subiendo…" : u.status === "ok" ? "adjuntado" : "no se pudo subir"}
              </li>
            ))}
          </ul>
        )}
        {!busy && <Link href="/cuenta" className={buttonClasses("primary")}>Ir a mi cuenta</Link>}
      </div>
    );
  }

  function pickFiles(list: FileList | null) {
    const chosen = Array.from(list ?? []);
    if (chosen.length > MAX_FILES) return setFileError(`Máximo ${MAX_FILES} archivos.`);
    const bad = chosen.find((f) => !TYPES.includes(f.type) || f.size > MAX_BYTES);
    if (bad) return setFileError(`"${bad.name}" no es válido: usa JPG, PNG, WEBP, HEIC o PDF de hasta 15 MB.`);
    setFileError(null);
    setFiles(chosen);
  }

  return (
    <form action={action} className="space-y-6" noValidate>
      {state.status === "error" && state.message && (
        <p role="alert" className="border-l-2 border-status-error bg-cream px-4 py-3 text-sm">{state.message}</p>
      )}
      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="f-categoryId" className="block text-sm font-medium">Categoría</label>
          <select id="f-categoryId" name="categoryId" defaultValue={defaults.categoryId ?? ""}
            className="mt-2 h-12 w-full rounded-xs border border-beige bg-warm-white px-4">
            <option value="">No estoy seguro</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <Field label="¿Qué pieza quieres?" name="productKind" defaultValue={defaults.productKind} placeholder="Jarrón, mochila, llaveros…"
          required errors={e.productKind} />
      </div>
      <div>
        <label htmlFor="f-description" className="block text-sm font-medium">Describe tu idea</label>
        <textarea id="f-description" name="description" required minLength={10} maxLength={5000} rows={5}
          placeholder="Para qué es, estilo, ocasión, cualquier detalle importante."
          aria-invalid={e.description ? true : undefined}
          className="mt-2 block w-full rounded-xs border border-beige bg-warm-white px-4 py-3 aria-invalid:border-status-error" />
        {e.description && <p className="mt-2 text-sm text-status-error">{e.description[0]}</p>}
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Colores" name="colors" placeholder="Rojo y dorado" errors={e.colors} />
        <Field label="Medidas" name="dimensions" placeholder="30 cm de alto" errors={e.dimensions} />
        <Field label="Materiales (separados por coma)" name="materials" placeholder="Arcilla, lana de alpaca" errors={e.materials} />
        <Field label="Cantidad" name="quantity" type="number" min={1} defaultValue={1} required errors={e.quantity} />
        <Field label="Nombre o mensaje a incluir (opcional)" name="personalizationText" errors={e.personalizationText} />
        <Field label="Fecha deseada (opcional)" name="desiredDate" type="date" errors={e.desiredDate} />
      </div>
      <div>
        <label htmlFor="f-extraDetails" className="block text-sm font-medium">Detalles adicionales (opcional)</label>
        <textarea id="f-extraDetails" name="extraDetails" maxLength={5000} rows={3}
          className="mt-2 block w-full rounded-xs border border-beige bg-warm-white px-4 py-3" />
      </div>
      <div>
        <label htmlFor="f-files" className="block text-sm font-medium">Fotos de referencia o diseños (opcional)</label>
        <input id="f-files" type="file" multiple accept={TYPES.join(",")} onChange={(ev) => pickFiles(ev.target.files)}
          className="mt-2 block w-full text-sm file:mr-4 file:border-0 file:bg-cream file:px-4 file:py-2" />
        <p className="mt-2 text-xs text-ink-muted">Hasta 5 archivos de 15 MB (JPG, PNG, WEBP, HEIC o PDF). Solo los ve nuestro equipo.</p>
        {fileError && <p className="mt-2 text-sm text-status-error">{fileError}</p>}
      </div>
      <Button type="submit" disabled={pending || Boolean(fileError)}>{pending ? "Enviando…" : "Enviar solicitud"}</Button>
    </form>
  );
}
