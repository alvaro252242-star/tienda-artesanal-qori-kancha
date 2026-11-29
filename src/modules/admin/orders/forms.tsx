"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { addOrderNote, changeOrderStatus, registerShipment, verifyPayment } from "./actions";

const idle: ActionState = { status: "idle" };
const input = "h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";

export function VerifyPaymentForm({ paymentId, number }: { paymentId: string; number: string }) {
  const [state, action, pending] = useActionState(verifyPayment, idle);
  const [rejecting, setRejecting] = useState(false);
  if (state.status === "ok") return <Status state={state} />;
  return (
    <form action={action} className="mt-3 space-y-3">
      <input type="hidden" name="paymentId" value={paymentId} />
      <input type="hidden" name="number" value={number} />
      {rejecting && <input name="reason" required placeholder="Motivo del rechazo (lo verá el cliente)" className={input} />}
      <div className="flex flex-wrap gap-3">
        {!rejecting && <Button type="submit" name="decision" value="approve" disabled={pending}>Aprobar pago</Button>}
        {rejecting ? (
          <>
            <Button type="submit" name="decision" value="reject" variant="secondary" disabled={pending}>Confirmar rechazo</Button>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>Cancelar</Button>
          </>
        ) : (
          <Button type="button" variant="ghost" onClick={() => setRejecting(true)}>Rechazar</Button>
        )}
      </div>
      <Status state={state} />
    </form>
  );
}

const LABEL = { preparing: "En preparación", shipped: "Enviado", in_transit: "En camino", delivered: "Entregado", cancelled: "Cancelar pedido" };

export function OrderStatusForm({ orderId, number, next }: { orderId: string; number: string; next: (keyof typeof LABEL)[] }) {
  const [state, action, pending] = useActionState(changeOrderStatus, idle);
  if (next.length === 0) return null;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="number" value={number} />
      <input name="note" placeholder="Nota opcional (por ejemplo, código de envío)" className={input} />
      <div className="flex flex-wrap gap-3">
        {next.map((s) => (
          <Button key={s} type="submit" name="status" value={s} disabled={pending} variant={s === "cancelled" ? "ghost" : "secondary"}>
            {LABEL[s]}
          </Button>
        ))}
      </div>
      <Status state={state} />
    </form>
  );
}

export function OrderNoteForm({ orderId, number }: { orderId: string; number: string }) {
  const [state, action, pending] = useActionState(addOrderNote, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="number" value={number} />
      <textarea name="body" rows={2} maxLength={2000} placeholder="Nota interna (el cliente no la ve)"
        className="block w-full rounded-xs border border-beige bg-warm-white px-3 py-2 text-sm" />
      <div className="flex items-center gap-3">
        <Button type="submit" variant="secondary" disabled={pending}>Guardar nota</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function ShipmentForm({ orderId, number, carrier, weightG }: { orderId: string; number: string; carrier: string | null; weightG: number | null }) {
  const [state, action, pending] = useActionState(registerShipment, idle);
  if (state.status === "ok") return <Status state={state} />;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="number" value={number} />
      <label className="block text-xs">Empresa de envío<input name="carrier" required defaultValue={carrier ?? ""} placeholder="Olva, Shalom, Serpost, DHL…" className={`mt-1 ${input}`} /></label>
      <label className="block text-xs">N.º de guía o seguimiento<input name="tracking" maxLength={80} className={`mt-1 ${input}`} /></label>
      <label className="block text-xs">Enlace de seguimiento (opcional)<input name="trackingUrl" type="url" placeholder="https://…" className={`mt-1 ${input}`} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs">Bultos<input name="packages" type="number" min={1} max={50} defaultValue={1} className={`mt-1 ${input}`} /></label>
        <label className="block text-xs">Peso real (kg)<input name="weightKg" inputMode="decimal" defaultValue={weightG ? String(weightG / 1000) : ""} className={`mt-1 ${input}`} /></label>
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Registrando…" : "Registrar despacho"}</Button>
      <p className="text-xs text-ink-muted">El cliente verá la empresa y el número de seguimiento en su pedido.</p>
      <Status state={state} />
    </form>
  );
}
