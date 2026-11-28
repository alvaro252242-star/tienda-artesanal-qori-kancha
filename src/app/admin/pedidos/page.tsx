import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClasses } from "@/components/ui/button";
import { requirePermission } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";
import { type OrderStatus, STATUS_LABEL } from "@/modules/orders/orders";

export const metadata: Metadata = { title: "Pedidos", robots: { index: false } };

async function Orders({ searchParams }: { searchParams: PageProps<"/admin/pedidos">["searchParams"] }) {
  const me = await requirePermission("orders.view", "/admin/pedidos");
  const sp = await searchParams;
  const estado = typeof sp.estado === "string" && sp.estado in STATUS_LABEL ? (sp.estado as OrderStatus) : null;
  const q = typeof sp.q === "string" ? sp.q.trim().toUpperCase().slice(0, 30) : "";
  const supabase = await createClient();
  let query = supabase
    .from("orders")
    .select("id, number, status, channel, total_cents, currency, created_at, is_test, contact, payments(status)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (estado) query = query.eq("status", estado);
  if (q) query = query.ilike("number", `%${q.replace(/[%_]/g, "")}%`);
  const { data: orders } = await query;

  return (
    <AdminShell me={me}>
      <AdminTitle title="Pedidos" subtitle="Tienda online y pedidos personalizados" />
      <form method="get" className="mb-8 flex flex-wrap gap-3">
        <input name="q" defaultValue={q} placeholder="Número (QK-1001)" className="h-11 rounded-xs border border-beige bg-warm-white px-4" />
        <select name="estado" defaultValue={estado ?? ""} className="h-11 rounded-xs border border-beige bg-warm-white px-3">
          <option value="">Todos</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className={buttonClasses("secondary")}>Filtrar</button>
      </form>
      {orders?.length === 0 && <p className="text-ink-muted">No hay pedidos con ese filtro.</p>}
      <ul className="divide-y divide-beige border-y border-beige">
        {(orders ?? []).map((o) => {
          const verifying = (o.payments ?? []).some((p: { status: string }) => p.status === "pending_verification");
          const contact = (o.contact ?? {}) as { full_name?: string; email?: string };
          return (
            <li key={o.id}>
              <Link href={`/admin/pedidos/${o.number}`} className="grid grid-cols-[1fr_auto] gap-4 px-2 py-4 transition-colors hover:bg-cream">
                <span>
                  <span className="font-medium">{o.number}</span>
                  {o.is_test && <span className="ml-2 text-xs text-status-warn uppercase">prueba</span>}
                  {o.channel === "custom" && <span className="ml-2 text-xs text-ink-muted uppercase">personalizado</span>}
                  <span className="block text-sm text-ink-muted">{contact.full_name ?? contact.email ?? "—"} · {formatDate(o.created_at)}</span>
                </span>
                <span className="text-right text-sm">
                  {formatMoney(Number(o.total_cents), o.currency)}
                  <span className={`block ${verifying ? "font-medium text-status-warn" : "text-ink-muted"}`}>
                    {verifying ? "Pago por verificar" : STATUS_LABEL[o.status as OrderStatus]}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </AdminShell>
  );
}

export default function Page(props: PageProps<"/admin/pedidos">) {
  return <Suspense fallback={<div className="flex-1" />}><Orders searchParams={props.searchParams} /></Suspense>;
}
