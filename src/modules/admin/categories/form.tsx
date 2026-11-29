"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import { saveCategory } from "./actions";

const input = "mt-1 h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";
const ICONS = [["ceramic", "Cerámica"], ["handbag", "Bolso"], ["backpack", "Mochila"], ["textile", "Textil"], ["souvenir", "Recuerdo"],
  ["decor", "Decoración"], ["accessory", "Accesorio"], ["custom", "Personalizado"]] as const;

export type CategoryRow = {
  id: string; name: string; slug: string; parentId: string | null; description: string | null; icon: string | null;
  position: number; isVisible: boolean; acceptsCustom: boolean; hsCode: string | null;
};

export function CategoryForm({ c, parents, defaultParent }: { c?: CategoryRow; parents: { id: string; label: string }[]; defaultParent?: string }) {
  const [state, action, pending] = useActionState(saveCategory, { status: "idle" });
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-6">
      {c && <input type="hidden" name="id" value={c.id} />}
      <label className="text-xs sm:col-span-2">Nombre<input name="name" required defaultValue={c?.name} className={input} /></label>
      <label className="text-xs sm:col-span-2">Dentro de
        <select name="parentId" defaultValue={c?.parentId ?? defaultParent ?? ""} className={input}>
          <option value="">(categoría principal)</option>
          {parents.filter((p) => p.id !== c?.id).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </label>
      <label className="text-xs">Ícono
        <select name="icon" defaultValue={c?.icon ?? "custom"} className={input}>{ICONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <label className="text-xs">Orden<input name="position" type="number" min={0} defaultValue={c?.position ?? 0} className={input} /></label>
      <label className="text-xs sm:col-span-4">Descripción<input name="description" defaultValue={c?.description ?? ""} className={input} /></label>
      <label className="text-xs sm:col-span-2">Dirección web (slug)<input name="slug" defaultValue={c?.slug} placeholder="automática" className={input} /></label>
      <label className="text-xs sm:col-span-2">Partida arancelaria HS (envíos al exterior)<input name="hsCode" defaultValue={c?.hsCode ?? ""} placeholder="Ej. 6913.90 cerámica decorativa" className={input} /></label>
      <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-6">
        <label className="flex items-center gap-2"><input type="checkbox" name="isVisible" defaultChecked={c?.isVisible ?? true} className="accent-brown" /> Visible</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="acceptsCustom" defaultChecked={c?.acceptsCustom ?? true} className="accent-brown" /> Acepta pedidos personalizados</label>
        <Button type="submit" variant={c ? "secondary" : "primary"} disabled={pending}>{c ? "Guardar" : "Crear categoría"}</Button>
        <Status state={state} />
      </div>
    </form>
  );
}
