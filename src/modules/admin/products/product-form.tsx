"use client";

import { useActionState } from "react";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import type { ActionState } from "../utils";
import { saveProduct } from "./actions";
import type { CategoryOption } from "./queries";

export type ProductFormValues = {
  id?: string;
  name?: string;
  slug?: string;
  categoryId?: string;
  productType?: string;
  description?: string | null;
  materials?: string[];
  origin?: string | null;
  careInstructions?: string | null;
  productionDays?: number | null;
  minOrderQty?: number;
  isCustomizable?: boolean;
  featured?: boolean;
  isListed?: boolean;
  isNewUntil?: string | null;
  seoTitle?: string | null;
  seoDescription?: string | null;
};

const area = "mt-2 block w-full rounded-xs border border-beige bg-warm-white px-4 py-3";
const select = "mt-2 h-12 w-full rounded-xs border border-beige bg-warm-white px-4";

export function ProductForm({ categories, values = {} }: { categories: CategoryOption[]; values?: ProductFormValues }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveProduct, { status: "idle" });
  const isNew = !values.id;
  return (
    <form action={action} className="space-y-6">
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Nombre" name="name" required defaultValue={values.name} placeholder="Jarrón ceremonial pintado a mano" />
        </div>
        <div>
          <label htmlFor="f-categoryId" className="block text-sm font-medium">Categoría</label>
          <select id="f-categoryId" name="categoryId" required defaultValue={values.categoryId ?? ""} className={select}>
            <option value="" disabled>Elige una categoría</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="f-productType" className="block text-sm font-medium">Tipo</label>
          <select id="f-productType" name="productType" defaultValue={values.productType ?? "stock"} className={select}>
            <option value="stock">Con stock (varias unidades)</option>
            <option value="unique">Pieza única</option>
            <option value="made_to_order">Hecho a pedido (sin stock)</option>
          </select>
        </div>
        {isNew && (
          <>
            <Field label="Precio (S/)" name="price" inputMode="decimal" required placeholder="120.00" />
            <Field label="SKU (opcional, se genera solo)" name="sku" placeholder="QK-JARRON-01" />
          </>
        )}
      </div>
      <div>
        <label htmlFor="f-description" className="block text-sm font-medium">Descripción</label>
        <textarea id="f-description" name="description" rows={6} maxLength={10000} defaultValue={values.description ?? ""} className={area} />
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Materiales (separados por coma)" name="materials" defaultValue={values.materials?.join(", ")} />
        <Field label="Origen" name="origin" defaultValue={values.origin ?? ""} placeholder="Cusco, Perú" />
        <Field label="Cantidad mínima de compra" name="minOrderQty" type="number" min={1} defaultValue={values.minOrderQty ?? 1} />
        <Field label="Días de elaboración (hecho a pedido)" name="productionDays" type="number" min={0} defaultValue={values.productionDays ?? ""} />
        <Field label="Marcar como nuevo hasta (opcional)" name="isNewUntil" type="date" defaultValue={values.isNewUntil ?? ""} />
        <Field label="Dirección web (slug, opcional)" name="slug" defaultValue={values.slug} placeholder="se genera desde el nombre" />
      </div>
      <div>
        <label htmlFor="f-care" className="block text-sm font-medium">Cuidados</label>
        <textarea id="f-care" name="careInstructions" rows={2} maxLength={2000} defaultValue={values.careInstructions ?? ""} className={area} />
      </div>
      <fieldset className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="isListed" defaultChecked={values.isListed ?? true} className="size-4 accent-brown" /> Visible en el catálogo</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="featured" defaultChecked={values.featured} className="size-4 accent-brown" /> Destacado</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="isCustomizable" defaultChecked={values.isCustomizable} className="size-4 accent-brown" /> Se puede personalizar</label>
      </fieldset>
      <details className="border-t border-beige pt-4">
        <summary className="cursor-pointer text-sm text-brown">Buscadores (SEO)</summary>
        <div className="mt-4 grid gap-6">
          <Field label="Título para Google (máx. 70)" name="seoTitle" maxLength={70} defaultValue={values.seoTitle ?? ""} />
          <Field label="Descripción para Google (máx. 170)" name="seoDescription" maxLength={170} defaultValue={values.seoDescription ?? ""} />
        </div>
      </details>
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : isNew ? "Crear borrador" : "Guardar cambios"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function Status({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return null;
  return (
    <p role={state.status === "error" ? "alert" : "status"} className={`text-sm ${state.status === "error" ? "text-status-error" : "text-status-ok"}`}>
      {state.message}
    </p>
  );
}
