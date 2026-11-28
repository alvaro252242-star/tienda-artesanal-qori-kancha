"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Status } from "../products/product-form";
import type { ActionState } from "../utils";
import { addExpense, deleteExpense } from "./actions";
import { EXPENSE_CATEGORIES } from "./categories";

const idle: ActionState = { status: "idle" };
const input = "mt-1 h-10 w-full rounded-xs border border-beige bg-warm-white px-3 text-sm";

export function ExpenseForm({ today }: { today: string }) {
  const [state, action, pending] = useActionState(addExpense, idle);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="text-xs text-ink-muted">Fecha<input type="date" name="spentOn" required defaultValue={today} className={input} /></label>
      <label className="text-xs text-ink-muted">Categoría
        <select name="category" className={input}>
          {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="text-xs text-ink-muted sm:col-span-2">Descripción<input name="description" required maxLength={300} placeholder="Por ejemplo: arcilla y esmaltes" className={input} /></label>
      <label className="text-xs text-ink-muted">Monto<input name="amount" required inputMode="decimal" placeholder="0.00" className={input} /></label>
      <label className="text-xs text-ink-muted">Moneda
        <select name="currency" className={input}><option value="PEN">Soles</option><option value="USD">Dólares</option></select>
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>Registrar gasto</Button>
        <Status state={state} />
      </div>
    </form>
  );
}

export function DeleteExpense({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deleteExpense, idle);
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button type="button" onClick={() => setConfirming(true)} className="text-xs text-ink-muted hover:text-status-error">Borrar</button>;
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="text-xs font-semibold text-status-error">Confirmar</button>
      <button type="button" onClick={() => setConfirming(false)} className="text-xs text-ink-muted">No</button>
      {state.status === "error" && <Status state={state} />}
    </form>
  );
}
