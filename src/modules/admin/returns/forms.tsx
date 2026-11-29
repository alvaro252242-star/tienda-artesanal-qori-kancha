"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { resolveReturn } from "./actions";

const input = "h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";

export function ResolveReturn({ id, status }: { id: string; status: string }) {
  const [state, action, pending] = useActionState(resolveReturn, { status: "idle" } as ActionState);
  if (state.status === "ok") return <Status state={state} />;
  return (
    <form action={action} className="mt-4 space-y-3">
      <input type="hidden" name="id" value={id} />
      <input name="note" placeholder={status === "requested" ? "Mensaje para el cliente (obligatorio si rechazas)" : "Nota opcional para el cliente"} className={input} />
      {status === "approved" && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="restock" className="accent-brown" /> La pieza está en buen estado: devolverla al stock</label>
      )}
      <div className="flex flex-wrap gap-2">
        {status === "requested" && <Button type="submit" name="status" value="approved" disabled={pending}>Aprobar</Button>}
        {status === "approved" && <Button type="submit" name="status" value="received" disabled={pending}>Marcar recibida</Button>}
        {status === "received" && <Button type="submit" name="status" value="refunded" disabled={pending}>Marcar reembolsada</Button>}
        {(status === "requested" || status === "approved") && <Button type="submit" name="status" value="rejected" variant="ghost" disabled={pending}>Rechazar</Button>}
      </div>
      {status === "received" && <p className="text-xs text-ink-muted">Primero devuelve el dinero por Yape, Plin o transferencia; luego márcala aquí.</p>}
      <Status state={state} />
    </form>
  );
}
