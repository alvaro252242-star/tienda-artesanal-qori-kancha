"use client";

import { useActionState } from "react";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { type TrackState, trackOrder } from "./actions";

export function TrackForm() {
  const [state, action, pending] = useActionState<TrackState, FormData>(trackOrder, { status: "idle" });
  return (
    <form action={action} className="space-y-5" noValidate>
      {state.status === "error" && <p role="alert" className="border-l-2 border-status-error bg-cream px-4 py-3 text-sm">{state.message}</p>}
      <Field label="Número de pedido" name="number" placeholder="QK-1001" autoComplete="off" required />
      <Field label="Código de seguimiento" name="code" placeholder="XXXX-XXXX-XXXX-XXXX" autoComplete="off" required />
      <Button type="submit" disabled={pending}>{pending ? "Buscando…" : "Ver pedido"}</Button>
    </form>
  );
}
