"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { type PaymentFormState, reportPayment } from "./actions";

export function PaymentReportForm({
  orderId,
  orderNumber,
  code,
  methods,
}: {
  orderId: string;
  orderNumber: string;
  code: string | null;
  methods: { key: string; label: string }[];
}) {
  const [state, action, pending] = useActionState<PaymentFormState, FormData>(reportPayment, { status: "idle" });
  if (state.status === "ok") {
    return <p role="status" className="border-l-2 border-status-ok bg-warm-white px-4 py-3 text-sm">{state.message}</p>;
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="orderNumber" value={orderNumber} />
      {code && <input type="hidden" name="code" value={code} />}
      <div>
        <label htmlFor="method" className="block text-sm font-medium">Pagaste con</label>
        <select id="method" name="method" className="mt-2 h-12 w-full rounded-xs border border-beige bg-warm-white px-4">
          {methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="operationCode" className="block text-sm font-medium">Número de operación</label>
        <input id="operationCode" name="operationCode" required maxLength={40} autoComplete="off"
          className="mt-2 h-12 w-full rounded-xs border border-beige bg-warm-white px-4 uppercase" />
        <p className="mt-2 text-xs text-ink-muted">Aparece en el comprobante de Yape, Plin o de tu banco.</p>
      </div>
      {state.status === "error" && <p role="alert" className="text-sm text-status-error">{state.message}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Enviando…" : "Informar pago"}</Button>
    </form>
  );
}
