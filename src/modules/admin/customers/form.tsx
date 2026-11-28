"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { updateCustomer } from "./actions";

const input = "mt-1 h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";

export function CustomerForm({ c }: { c: { id: string; full_name: string | null; phone: string | null; country: string | null; segment: string | null } }) {
  const [state, action, pending] = useActionState(updateCustomer, { status: "idle" } as ActionState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={c.id} />
      <label className="block text-xs text-ink-muted">Nombre<input name="fullName" defaultValue={c.full_name ?? ""} className={input} /></label>
      <label className="block text-xs text-ink-muted">Teléfono<input name="phone" defaultValue={c.phone ?? ""} className={input} /></label>
      <label className="block text-xs text-ink-muted">País (2 letras)<input name="country" maxLength={2} defaultValue={c.country ?? ""} className={`${input} uppercase`} /></label>
      <label className="block text-xs text-ink-muted">Segmento<input name="segment" list="segmentos" defaultValue={c.segment ?? ""} placeholder="Por ejemplo: mayorista, frecuente" className={input} /></label>
      <datalist id="segmentos"><option value="Frecuente" /><option value="Mayorista" /><option value="Turista" /><option value="Empresa" /></datalist>
      <Button type="submit" variant="secondary" disabled={pending}>Guardar</Button>
      <Status state={state} />
    </form>
  );
}
