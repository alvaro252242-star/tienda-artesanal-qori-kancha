import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { ReturnForm } from "@/modules/account/forms";
import { RETURN_STATUS } from "@/modules/account/labels";
import { AccountShell } from "@/modules/account/shell";

export const metadata: Metadata = { title: "Devoluciones", robots: { index: false } };

/** Plazo para pedir una devolución, en días desde la entrega (lo mismo que exige la base). */
const RETURN_WINDOW_DAYS = 7;

function returnDeadline(history: { to_status: string; created_at: string }[]) {
  const delivered = history.filter((h) => h.to_status === "delivered").map((h) => h.created_at).sort().at(-1);
  if (!delivered) return null;
  const deadline = new Date(new Date(delivered).getTime() + RETURN_WINDOW_DAYS * 86400000);
  return { deadline: deadline.toISOString(), open: deadline.getTime() > Date.now() };
}


async function Returns() {
  const me = await requireUser("/cuenta/devoluciones");
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("id").eq("profile_id", me.userId).maybeSingle();
  const [{ data: orders }, { data: returns }] = c
    ? await Promise.all([
        supabase.from("orders").select("id, number, items:order_items(id, product_name, quantity), history:order_status_history(to_status, created_at)")
          .eq("customer_id", c.id).eq("status", "delivered").order("updated_at", { ascending: false }).limit(20),
        supabase.from("returns").select("id, order_id, status, reason, resolution_note, created_at, updated_at, items:return_items(order_item_id, quantity)")
          .eq("customer_id", c.id).order("created_at", { ascending: false }),
      ])
    : [{ data: [] }, { data: [] }];
  const used = new Map<string, number>();
  for (const r of returns ?? []) {
    if (r.status === "rejected") continue;
    for (const it of (r.items ?? []) as { order_item_id: string; quantity: number }[]) used.set(it.order_item_id, (used.get(it.order_item_id) ?? 0) + it.quantity);
  }
  const openOrders = new Set((returns ?? []).filter((r) => r.status === "requested").map((r) => r.order_id));
  const numberOf = new Map((orders ?? []).map((o) => [o.id, o.number]));
  const nameOf = new Map((orders ?? []).flatMap((o) => ((o.items ?? []) as { id: string; product_name: string }[]).map((i) => [i.id, i.product_name])));

  return (
    <AccountShell me={me}>
      <h1 className="font-display text-4xl font-medium">Devoluciones</h1>
      <p className="mt-2 max-w-2xl text-ink-muted">Si una pieza de un pedido entregado llegó dañada o no es lo que esperabas, pide la devolución aquí. Tienes {RETURN_WINDOW_DAYS} días desde la entrega para pedirla. Revisamos cada caso y te respondemos por este medio.</p>
      <div className="mt-10 grid gap-14 lg:grid-cols-2">
        <section>
          <h2 className="eyebrow">Pedir una devolución</h2>
          {!orders?.length && <p className="mt-4 text-ink-muted">Aparecerán aquí tus pedidos entregados.</p>}
          <ul className="mt-4 space-y-6">
            {(orders ?? []).map((o) => {
              const items = ((o.items ?? []) as { id: string; product_name: string; quantity: number }[])
                .map((i) => ({ id: i.id, name: i.product_name, max: i.quantity - (used.get(i.id) ?? 0) })).filter((i) => i.max > 0);
              const term = returnDeadline((o.history ?? []) as { to_status: string; created_at: string }[]);
              return (
                <li key={o.id} className="border border-beige p-5">
                  <p className="font-medium">Pedido {o.number}</p>
                  {term && <p className="text-xs text-ink-muted">{term.open ? `Puedes pedirla hasta el ${formatDate(term.deadline)}` : `El plazo venció el ${formatDate(term.deadline)}`}</p>}
                  {term && !term.open ? null
                    : openOrders.has(o.id) ? <p className="mt-2 text-sm text-ink-muted">Ya tienes una solicitud en revisión para este pedido.</p>
                    : items.length === 0 ? <p className="mt-2 text-sm text-ink-muted">Todas sus piezas ya tienen devolución.</p>
                    : <ReturnForm orderId={o.id} items={items} />}
                </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h2 className="eyebrow">Tus solicitudes</h2>
          {!returns?.length && <p className="mt-4 text-ink-muted">No tienes devoluciones.</p>}
          <ul className="mt-4 divide-y divide-beige border-y border-beige">
            {(returns ?? []).map((r) => (
              <li key={r.id} className="py-4 text-sm">
                <p className="flex justify-between gap-3">
                  <span className="font-medium">Pedido {numberOf.get(r.order_id) ?? ""}</span>
                  <span className={r.status === "rejected" ? "text-status-error" : "text-brown"}>{RETURN_STATUS[r.status as keyof typeof RETURN_STATUS]}</span>
                </p>
                <p className="text-ink-muted">{((r.items ?? []) as { order_item_id: string; quantity: number }[]).map((i) => `${i.quantity} × ${nameOf.get(i.order_item_id) ?? "pieza"}`).join(", ")}</p>
                <p className="mt-1">“{r.reason}”</p>
                {r.resolution_note && <p className="mt-1 border-l-2 border-wood pl-3">Qori Kancha: {r.resolution_note}</p>}
                <p className="mt-1 text-xs text-ink-muted">{formatDate(r.created_at)}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AccountShell>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="flex-1" />}><Returns /></Suspense>;
}
