"use client";

import { useActionState, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { type ActionState, centsToInput } from "../utils";
import { moveStock, registerImage, saveAttributes, saveVariant } from "./actions";
import { Status } from "./product-form";

const input = "mt-1 h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";

export type VariantRow = {
  id: string;
  title: string | null;
  sku: string;
  priceCents: number;
  compareAtCents: number | null;
  costCents: number | null;
  options: Record<string, string>;
  weightG: number | null;
  minStock: number;
  isActive: boolean;
  isDefault: boolean;
};

export function VariantForm({ productId, variant }: { productId: string; variant?: VariantRow }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveVariant, { status: "idle" });
  const formRef = useRef<HTMLFormElement>(null);
  const v = variant;
  return (
    <form
      ref={formRef}
      action={async (fd) => {
        await action(fd);
        if (!v) formRef.current?.reset();
      }}
      className="grid gap-3 border border-beige p-4 sm:grid-cols-6"
    >
      <input type="hidden" name="productId" value={productId} />
      {v && <input type="hidden" name="id" value={v.id} />}
      <label className="text-xs sm:col-span-2">Nombre de la opción
        <input name="title" defaultValue={v?.title ?? ""} placeholder="Mediano · Rojo" className={input} />
      </label>
      <label className="text-xs sm:col-span-2">SKU
        <input name="sku" required defaultValue={v?.sku ?? ""} className={`${input} uppercase`} />
      </label>
      <label className="text-xs">Precio S/
        <input name="price" required inputMode="decimal" defaultValue={centsToInput(v?.priceCents)} className={input} />
      </label>
      <label className="text-xs">Antes S/ (oferta)
        <input name="compareAt" inputMode="decimal" defaultValue={centsToInput(v?.compareAtCents)} className={input} />
      </label>
      <label className="text-xs">Costo S/ (privado)
        <input name="cost" inputMode="decimal" defaultValue={centsToInput(v?.costCents)} className={input} />
      </label>
      <label className="text-xs sm:col-span-3">Características para filtros
        <input name="options" defaultValue={Object.entries(v?.options ?? {}).map(([k, x]) => `${k}: ${x}`).join("; ")}
          placeholder="color: Rojo; talla: M" className={input} />
      </label>
      <label className="text-xs">Peso (g)
        <input name="weightG" type="number" min={0} defaultValue={v?.weightG ?? ""} className={input} />
      </label>
      <label className="text-xs">Alerta stock bajo
        <input name="minStock" type="number" min={0} defaultValue={v?.minStock ?? 0} className={input} />
      </label>
      <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-6">
        {v && <label className="flex items-center gap-2"><input type="checkbox" name="isActive" defaultChecked={v.isActive} className="accent-brown" /> Activa</label>}
        <label className="flex items-center gap-2"><input type="checkbox" name="isDefault" defaultChecked={v?.isDefault} className="accent-brown" /> Principal</label>
        <Button type="submit" variant={v ? "secondary" : "primary"} disabled={pending}>{pending ? "Guardando…" : v ? "Guardar" : "Agregar opción"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function StockForm({
  productId,
  variants,
  locations,
}: {
  productId: string;
  variants: { id: string; label: string }[];
  locations: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(moveStock, { status: "idle" });
  const [direction, setDirection] = useState("in");
  return (
    <form action={action} className="grid gap-3 border border-beige p-4 sm:grid-cols-6">
      <input type="hidden" name="productId" value={productId} />
      <label className="text-xs sm:col-span-2">Opción
        <select name="variantId" className={input}>{variants.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
      </label>
      <label className="text-xs">Ubicación
        <select name="locationId" className={input}>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      </label>
      <label className="text-xs">Movimiento
        <select name="direction" value={direction} onChange={(e) => setDirection(e.target.value)} className={input}>
          <option value="in">Entrada (+)</option>
          <option value="out">Salida (−)</option>
        </select>
      </label>
      <label className="text-xs">Cantidad
        <input name="quantity" type="number" min={1} required defaultValue={1} className={input} />
      </label>
      <label className="text-xs">Tipo
        <select name="type" className={input} key={direction}>
          {direction === "in" && <option value="purchase">Ingreso de mercadería</option>}
          <option value="adjustment">Ajuste</option>
          <option value="count_correction">Corrección por conteo</option>
          {direction === "in" && <option value="return">Devolución</option>}
        </select>
      </label>
      <label className="text-xs sm:col-span-4">Motivo (queda en el historial)
        <input name="reason" required minLength={3} placeholder="Llegada de taller, pieza rota, conteo…" className={input} />
      </label>
      <div className="flex items-end gap-4 sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Registrar"}</Button>
      </div>
      <div className="sm:col-span-6"><Status state={state} /></div>
    </form>
  );
}

export type AttributeDef = {
  key: string; label: string; type: string; unit: string | null; options: string[]; isRequired: boolean;
  value: string | string[] | null;
};

export function AttributesForm({ productId, attributes }: { productId: string; attributes: AttributeDef[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveAttributes, { status: "idle" });
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="productId" value={productId} />
      <div className="grid gap-4 sm:grid-cols-2">
        {attributes.map((a) => {
          const name = `attr_${a.key}`;
          const label = `${a.label}${a.unit ? ` (${a.unit})` : ""}${a.isRequired ? " *" : ""}`;
          if (a.type === "select" || a.type === "boolean") {
            const opts = a.type === "boolean" ? [["true", "Sí"], ["false", "No"]] : a.options.map((o) => [o, o]);
            return (
              <label key={a.key} className="text-sm">{label}
                <select name={name} defaultValue={(a.value as string) ?? ""} className={input}>
                  <option value="">—</option>
                  {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
            );
          }
          if (a.type === "multiselect") {
            const selected = Array.isArray(a.value) ? a.value : [];
            return (
              <fieldset key={a.key} className="text-sm sm:col-span-2">
                <legend>{label}</legend>
                <div className="mt-2 flex flex-wrap gap-3">
                  {a.options.map((o) => (
                    <label key={o} className="flex items-center gap-2">
                      <input type="checkbox" name={name} value={o} defaultChecked={selected.includes(o)} className="accent-brown" /> {o}
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          }
          return (
            <label key={a.key} className={`text-sm ${a.type === "long_text" ? "sm:col-span-2" : ""}`}>{label}
              <input name={name} defaultValue={(a.value as string) ?? ""} inputMode={a.type === "number" || a.type === "measure" ? "decimal" : undefined} className={input} />
            </label>
          );
        })}
      </div>
      <div className="flex items-center gap-4">
        <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Guardando…" : "Guardar características"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function ImageUploader({ productId, productName }: { productId: string; productName: string }) {
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<string[]>([]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const supabase = createClient();
    const log: string[] = [];
    for (const file of Array.from(files).slice(0, 10)) {
      if (!IMAGE_TYPES.includes(file.type) || file.size > 10 * 1024 * 1024) {
        log.push(`${file.name}: usa JPG, PNG o WEBP de hasta 10 MB`);
        continue;
      }
      const size = await new Promise<{ width: number; height: number }>((resolve) => {
        const img = new window.Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => resolve({ width: 0, height: 0 });
        img.src = URL.createObjectURL(file);
      });
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const path = `products/${productId}/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from("catalog").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
      if (up.error) {
        log.push(`${file.name}: no se pudo subir`);
        continue;
      }
      const res = await registerImage(productId, path, size, productName);
      log.push(res.ok ? `${file.name}: lista` : `${file.name}: ${res.message}`);
    }
    setMessages(log);
    setBusy(false);
  }

  return (
    <div>
      <label className={`inline-flex h-11 cursor-pointer items-center bg-brown px-6 text-xs font-semibold tracking-[0.16em] text-warm-white uppercase hover:bg-ink ${busy ? "opacity-50" : ""}`}>
        {busy ? "Subiendo…" : "Subir fotos"}
        <input type="file" accept={IMAGE_TYPES.join(",")} multiple disabled={busy} className="sr-only" onChange={(e) => upload(e.target.files)} />
      </label>
      <p className="mt-2 text-xs text-ink-muted">JPG, PNG o WEBP, hasta 10 MB. La primera foto es la portada del producto.</p>
      {messages.length > 0 && <ul className="mt-2 text-sm" aria-live="polite">{messages.map((m) => <li key={m}>{m}</li>)}</ul>}
    </div>
  );
}
