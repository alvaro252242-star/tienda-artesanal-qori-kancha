import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { formatDate, formatMoney } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CashAdjustForm, CloseSessionForm, OpenSessionForm, Register, VoidSaleForm } from "@/modules/admin/pos/register";
import { AdminShell, AdminTitle } from "@/modules/admin/shell";

export const metadata: Metadata = { title: "Caja", robots: { index: false } };

async function Cash({ searchParams }: { searchParams: PageProps<"/admin/caja">["searchParams"] }) {
  const me = await requireUser("/admin/caja");
  const can = (p: string) => me.permissions.includes(p);
  if (!can("pos.sell") && !can("pos.cash")) forbidden();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: locations }, { data: sessions, error }, { data: methods }] = await Promise.all([
    supabase.from("inventory_locations").select("id, name").eq("is_active", true).eq("sells_pos", true).order("created_at"),
    supabase.from("cash_sessions").select("id, number, location_id, opening_cents, opened_at").eq("status", "open"),
    supabase.from("payment_methods_config").select("key, label").eq("enabled", true).eq("available_pos", true).order("key"),
  ]);
  if (error) console.error("[admin] caja:", error.message);
  const locs = locations ?? [];
  const wanted = typeof sp.ubicacion === "string" ? sp.ubicacion : "";
  const open = sessions ?? [];
  const session = open.find((s) => s.location_id === wanted) ?? (wanted ? undefined : open[0]);
  const location = locs.find((l) => l.id === (session?.location_id ?? wanted)) ?? locs[0];
  // Efectivo primero: es lo más usado en tienda.
  const payMethods = (methods ?? []).sort((a, b) => (a.key === "cash" ? -1 : b.key === "cash" ? 1 : 0));

  let expected = 0;
  let sales: { id: string; number: string; total_cents: number; status: string; created_at: string }[] = [];
  if (session) {
    const [{ data: moves }, { data: orders }] = await Promise.all([
      supabase.from("cash_movements").select("method, amount_cents").eq("session_id", session.id),
      supabase.from("orders").select("id, number, total_cents, status, created_at").eq("cash_session_id", session.id)
        .order("created_at", { ascending: false }).limit(20),
    ]);
    expected = Number(session.opening_cents) + (moves ?? []).filter((m) => m.method === "cash").reduce((s, m) => s + Number(m.amount_cents), 0);
    sales = (orders ?? []) as typeof sales;
  }
  const sold = sales.filter((o) => o.status === "delivered");

  return (
    <AdminShell me={me}>
      <AdminTitle title="Caja" subtitle={session ? `Caja #${session.number} · ${location?.name} · abierta ${formatDate(session.opened_at)}` : "Ventas en la tienda física"}
        action={open.length > 1 || (locs.length > 1 && !session) ? (
          <nav aria-label="Ubicación" className="flex flex-wrap gap-2 text-sm">
            {locs.map((l) => (
              <Link key={l.id} href={`/admin/caja?ubicacion=${l.id}`} className={`rounded-xs border px-3 py-1.5 ${l.id === location?.id ? "border-brown bg-cream" : "border-beige"}`}>{l.name}</Link>
            ))}
          </nav>
        ) : undefined} />
      {error && <p className="text-status-error">No se pudo cargar la caja. Si acabas de actualizar, falta aplicar la migración del punto de venta.</p>}
      {!error && locs.length === 0 && <p className="text-ink-muted">No hay ubicaciones que vendan en caja. Actívalo en Inventario → Ubicaciones.</p>}

      {!session && location && (
        can("pos.cash") ? (
          <section className="reveal border border-beige bg-cream p-6">
            <h2 className="mb-4 font-display text-2xl">Abrir caja</h2>
            <OpenSessionForm locations={locs} />
          </section>
        ) : (
          <p className="text-ink-muted">La caja de {location.name} está cerrada. Pide a quien tenga el permiso de caja que la abra.</p>
        )
      )}

      {session && can("pos.sell") && (
        payMethods.length ? (
          <Register sessionId={session.id} methods={payMethods} canDiscount={can("pos.discount")} canTest={can("settings.manage")} />
        ) : (
          <p className="text-status-error">No hay medios de pago activos en caja. Actívalos en Pagos y entregas.</p>
        )
      )}

      {session && (
        <div className="mt-14 grid gap-10 border-t border-beige pt-8 lg:grid-cols-3">
          <section>
            <h2 className="mb-3 font-display text-xl">Ventas de esta caja</h2>
            <p className="mb-3 text-sm text-ink-muted">{sold.length} venta{sold.length === 1 ? "" : "s"} · {formatMoney(sold.reduce((s, o) => s + Number(o.total_cents), 0))}</p>
            <ul className="divide-y divide-beige border-y border-beige text-sm">
              {sales.map((o) => (
                <li key={o.id} className="py-2">
                  <span className="flex justify-between gap-3">
                    <Link href={`/admin/caja/ticket/${o.number}`} className="hover:text-brown">{o.number}</Link>
                    <span className={`tabular-nums ${o.status === "refunded" ? "text-ink-muted line-through" : ""}`}>{formatMoney(Number(o.total_cents))}</span>
                  </span>
                  {o.status === "delivered" && can("pos.refund") && <VoidSaleForm orderId={o.id} />}
                </li>
              ))}
            </ul>
          </section>
          {can("pos.cash") && (
            <>
              <section><h2 className="mb-3 font-display text-xl">Ingreso o retiro de efectivo</h2><CashAdjustForm sessionId={session.id} /></section>
              <section><h2 className="mb-3 font-display text-xl">Cerrar caja</h2><CloseSessionForm sessionId={session.id} expected={expected} /></section>
            </>
          )}
        </div>
      )}
    </AdminShell>
  );
}

export default function CashPage(props: PageProps<"/admin/caja">) {
  return <Suspense fallback={<div className="flex-1" />}><Cash searchParams={props.searchParams} /></Suspense>;
}
