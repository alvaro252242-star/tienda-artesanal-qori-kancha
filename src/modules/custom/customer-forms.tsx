"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/modules/admin/utils";
import { answerProposal, answerQuote, customerMessage, payCustomOrder } from "./customer-actions";

const idle: ActionState = { status: "idle" };
const area = "mt-2 w-full rounded-xs border border-beige bg-warm-white px-4 py-3 text-sm";

function Feedback({ state }: { state: ActionState }) {
  if (state.status === "idle" || !state.message) return null;
  return state.status === "ok"
    ? <p role="status" className="border-l-2 border-status-ok bg-warm-white px-4 py-3 text-sm">{state.message}</p>
    : <p role="alert" className="text-sm text-status-error">{state.message}</p>;
}

export function CustomerMessageForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(customerMessage, idle);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <label htmlFor="body" className="sr-only">Mensaje</label>
      <textarea id="body" name="body" required rows={3} maxLength={5000} placeholder="Escríbenos una duda o la información que te pedimos" className={area} />
      <Button type="submit" variant="secondary" disabled={pending}>{pending ? "Enviando…" : "Enviar mensaje"}</Button>
      <Feedback state={state} />
    </form>
  );
}

export function QuoteAnswerForm({ requestId, quoteId }: { requestId: string; quoteId: string }) {
  const [state, action, pending] = useActionState(answerQuote, idle);
  const [rejecting, setRejecting] = useState(false);
  if (state.status === "ok") return <Feedback state={state} />;
  return (
    <form action={action} className="mt-4 space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="quoteId" value={quoteId} />
      {rejecting && <textarea name="comment" rows={2} maxLength={1000} placeholder="¿Qué te gustaría cambiar? (opcional)" className={area} />}
      <div className="flex flex-wrap gap-3">
        {!rejecting && <Button type="submit" name="decision" value="accept" disabled={pending}>Aceptar cotización</Button>}
        {rejecting ? (
          <>
            <Button type="submit" name="decision" value="reject" variant="secondary" disabled={pending}>Enviar respuesta</Button>
            <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>Volver</Button>
          </>
        ) : (
          <Button type="button" variant="ghost" onClick={() => setRejecting(true)}>No por ahora</Button>
        )}
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function ProposalAnswerForm({ requestId, proposalId }: { requestId: string; proposalId: string }) {
  const [state, action, pending] = useActionState(answerProposal, idle);
  if (state.status === "ok") return <Feedback state={state} />;
  return (
    <form action={action} className="mt-4 space-y-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="proposalId" value={proposalId} />
      <textarea name="comment" rows={2} maxLength={1000} placeholder="Comentario (necesario si pides cambios)" className={area} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" name="decision" value="approved" disabled={pending}>Aprobar diseño</Button>
        <Button type="submit" name="decision" value="changes_requested" variant="secondary" disabled={pending}>Pedir cambios</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function CustomPaymentForm({ requestId, orderId, methods }: {
  requestId: string; orderId: string; methods: { key: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(payCustomOrder, idle);
  if (state.status === "ok") return <Feedback state={state} />;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="orderId" value={orderId} />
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
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Enviando…" : "Informar pago"}</Button>
      <Feedback state={state} />
    </form>
  );
}
